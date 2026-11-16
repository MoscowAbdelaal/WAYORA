import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { ProviderStatus } from '../../common/provider-status';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { MEDIA_ENTITY_LIMITS, MediaEntityType, UploadedMediaFile } from '../media/media.constants';
import { MediaUploadService } from '../media/media-upload.service';
import { CreateHotelDto } from './dto/create-hotel.dto';
import { HotelResponseDto } from './dto/hotel-response.dto';
import { UpdateHotelDto } from './dto/update-hotel.dto';
import { Hotel, HotelDocument, HotelPhoto } from './schemas/hotel.schema';

interface LocationNames {
  city: { city_id: string; name: string };
  country: { code: string; name: string };
}

@Injectable()
export class HotelsService {
  constructor(
    private readonly media: MediaUploadService,
    private readonly resourceAccess: ResourceAccessPolicy,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() @InjectModel(City.name) private readonly cities?: Model<City>,
    @Optional() @InjectModel(Country.name) private readonly countries?: Model<Country>,
  ) {}

  /** Administrator-only (enforced by the controller). */
  async create(
    actor: AuthenticatedUser,
    input: CreateHotelDto,
    files: UploadedMediaFile[] | undefined,
  ): Promise<HotelResponseDto> {
    const hotels = this.requireHotels();
    if (!files?.length) invalid('files', 'At least one hotel photo is required');
    this.assertPhotoCount(files);
    const location = await this.requireLocation(input.cityId, input.countryCode);

    const hotelId = new Types.ObjectId();
    const uploaded = await this.media.upload(MediaEntityType.Hotel, hotelId.toString(), actor.id, files);
    const photos = toPhotos(uploaded.images);

    try {
      const hotel = await hotels.create({
        _id: hotelId,
        name: input.name,
        address: input.address,
        cityId: location.city.city_id,
        countryCode: location.country.code,
        description: input.description,
        photos,
        starClassification: input.starClassification,
        amenities: input.amenities,
        status: ProviderStatus.Active,
      });
      return toHotelResponse(hotel, location);
    } catch (error) {
      await Promise.all(
        photos.map((photo) =>
          this.media.removeForEntity(photo.assetId, MediaEntityType.Hotel, hotelId.toString()).catch(() => undefined),
        ),
      );
      throw error;
    }
  }

  async findById(hotelId: string): Promise<HotelResponseDto> {
    const hotel = await this.findHotel(hotelId);
    return toHotelResponse(hotel, await this.resolveStoredLocation(hotel));
  }

  /**
   * Hotel-moderator-only (enforced by the controller). Ownership comes from the moderator's
   * persisted `assignedProviderId`, never from the request.
   */
  async update(
    actor: AuthenticatedUser,
    hotelId: string,
    input: UpdateHotelDto,
    files: UploadedMediaFile[] | undefined,
  ): Promise<HotelResponseDto> {
    const hotels = this.requireHotels();
    if (!Types.ObjectId.isValid(hotelId)) throw hotelNotFound();
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    const hotel = await this.findHotel(hotelId);
    const hasPhotos = Boolean(files?.length);
    if (
      input.name === undefined &&
      input.address === undefined &&
      input.cityId === undefined &&
      input.countryCode === undefined &&
      input.description === undefined &&
      input.starClassification === undefined &&
      input.amenities === undefined &&
      !hasPhotos
    ) {
      invalid('body', 'Provide at least one hotel field or a replacement photo set');
    }
    if (hasPhotos) this.assertPhotoCount(files!);

    const cityId = input.cityId ?? hotel.cityId;
    const countryCode = input.countryCode ?? hotel.countryCode;
    const location =
      input.cityId !== undefined || input.countryCode !== undefined
        ? await this.requireLocation(cityId, countryCode)
        : await this.resolveStoredLocation(hotel);

    const updates: Partial<Hotel> = {};
    if (input.name !== undefined) updates.name = input.name;
    if (input.address !== undefined) updates.address = input.address;
    if (input.cityId !== undefined) updates.cityId = location.city.city_id;
    if (input.countryCode !== undefined) updates.countryCode = location.country.code;
    if (input.description !== undefined) updates.description = input.description;
    if (input.starClassification !== undefined) updates.starClassification = input.starClassification;
    if (input.amenities !== undefined) updates.amenities = input.amenities;

    if (hasPhotos) {
      const uploaded = await this.media.replaceEntityImages(MediaEntityType.Hotel, hotelId, actor.id, files!);
      updates.photos = toPhotos(uploaded.images);
    }

    try {
      const updated = await hotels.findByIdAndUpdate(
        hotel._id,
        { $set: updates },
        { returnDocument: 'after', runValidators: true },
      );
      if (!updated) throw hotelNotFound();
      return toHotelResponse(updated, location);
    } catch (error) {
      if (updates.photos && !(error instanceof NotFoundException)) {
        await hotels.updateOne({ _id: hotel._id }, { $set: { photos: updates.photos } }).catch(() => undefined);
      }
      throw error;
    }
  }

  private assertPhotoCount(files: UploadedMediaFile[]): void {
    const limit = MEDIA_ENTITY_LIMITS[MediaEntityType.Hotel];
    if (files.length > limit) invalid('files', `A hotel accepts at most ${limit} photos`);
  }

  private async requireLocation(cityId: string, countryCode: string): Promise<LocationNames> {
    const { cities, countries } = this.requireReferenceData();
    const city = await cities.findOne({ city_id: cityId }).lean();
    if (!city) invalid('cityId', 'cityId must reference a canonical seeded city_id');
    const country = await countries.findOne({ code: countryCode }).lean();
    if (!country) invalid('countryCode', 'countryCode must reference a canonical seeded country code');
    if (city.country_code !== country.code) {
      invalid('countryCode', 'countryCode does not match the seeded country of cityId');
    }
    const cityCountry = await countries.findOne({ code: city.country_code }).lean();
    if (!cityCountry) {
      throw new ServiceUnavailableException('Hotel reference data is inconsistent; run the reference seed');
    }
    return {
      city: { city_id: city.city_id, name: city.name },
      country: { code: country.code, name: country.name },
    };
  }

  private async resolveStoredLocation(hotel: Pick<Hotel, 'cityId' | 'countryCode'>): Promise<LocationNames> {
    const { cities, countries } = this.requireReferenceData();
    const [city, country] = await Promise.all([
      cities.findOne({ city_id: hotel.cityId }).lean(),
      countries.findOne({ code: hotel.countryCode }).lean(),
    ]);
    if (!city || !country || city.country_code !== country.code) {
      throw new ServiceUnavailableException('Hotel reference data is inconsistent; run the reference seed');
    }
    return {
      city: { city_id: city.city_id, name: city.name },
      country: { code: country.code, name: country.name },
    };
  }

  private async findHotel(hotelId: string): Promise<HotelDocument> {
    const hotels = this.requireHotels();
    if (!Types.ObjectId.isValid(hotelId)) throw hotelNotFound();
    const hotel = await hotels.findById(hotelId);
    if (!hotel) throw hotelNotFound();
    return hotel;
  }

  private async assignedHotelId(userId: string): Promise<string | undefined> {
    if (!this.users) {
      throw new ServiceUnavailableException('Hotel profiles are unavailable because the database is not configured');
    }
    const user = await this.users.findById(userId).select('assignedProviderId');
    return user?.assignedProviderId?.toString() ?? undefined;
  }

  private requireHotels(): Model<Hotel> {
    if (!this.hotels) {
      throw new ServiceUnavailableException('Hotel profiles are unavailable because the database is not configured');
    }
    return this.hotels;
  }

  private requireReferenceData(): { cities: Model<City>; countries: Model<Country> } {
    if (!this.cities || !this.countries) {
      throw new ServiceUnavailableException('Hotel reference data is unavailable; run the reference seed');
    }
    return { cities: this.cities, countries: this.countries };
  }
}

function toPhotos(images: Array<{ id: string; url: string }>): HotelPhoto[] {
  return images.map((image) => ({ assetId: image.id, url: image.url }));
}

function toHotelResponse(hotel: HotelDocument, location: LocationNames): HotelResponseDto {
  return {
    id: hotel._id.toString(),
    name: hotel.name,
    address: hotel.address,
    city: location.city,
    country: location.country,
    description: hotel.description,
    photos: hotel.photos.map((photo) => ({ assetId: photo.assetId, url: photo.url })),
    starClassification: hotel.starClassification,
    amenities: [...hotel.amenities],
  };
}

function invalid(field: string, message: string): never {
  throw new BadRequestException({
    message: [message],
    errors: [{ field, messages: [message] }],
  });
}

function hotelNotFound(): NotFoundException {
  return new NotFoundException('Hotel not found');
}
