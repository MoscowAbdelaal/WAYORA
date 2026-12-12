import {
  BadRequestException,
  Inject,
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
import { publicAuthorLabel } from '../users/deactivation-integration';
import { MEDIA_ENTITY_LIMITS, MediaEntityType, UploadedMediaFile } from '../media/media.constants';
import { MediaUploadService } from '../media/media-upload.service';
import { CreateHotelDto } from './dto/create-hotel.dto';
import { HotelDetailsQueryDto } from './dto/hotel-details-query.dto';
import { HotelDetailsResponseDto, HotelReviewItemResponseDto } from './dto/hotel-details-response.dto';
import { HotelPublicReviewsResponseDto } from './dto/hotel-public-reviews-response.dto';
import { ListHotelReviewsQueryDto } from './dto/list-hotel-reviews-query.dto';
import { HOTEL_CLOCK_TIME, hotelClockTimeMessage } from './dto/hotel-fields';
import { HotelResponseDto } from './dto/hotel-response.dto';
import { HotelStandardTimesDto, SetHotelStandardTimesDto } from './dto/hotel-standard-times.dto';
import { UpdateHotelDto } from './dto/update-hotel.dto';
import { HOTEL_ROOM_AVAILABILITY, type HotelRoomAvailability } from './hotel-room-availability';
import { HOTEL_REVIEW_PREVIEW_LIMIT, HotelReview, HotelReviewDocument } from './schemas/hotel-review.schema';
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
    @Optional() @InjectModel(HotelReview.name) private readonly reviews?: Model<HotelReview>,
    @Optional() @Inject(HOTEL_ROOM_AVAILABILITY) private readonly roomAvailability?: HotelRoomAvailability,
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
   * Public paginated reviews (HTL-24). The average and rating count are the values maintained
   * when a review is created, edited, or deleted. This read does not aggregate the rating history.
   */
  async listReviews(hotelId: string, query: ListHotelReviewsQueryDto): Promise<HotelPublicReviewsResponseDto> {
    const hotel = await this.findHotel(hotelId);
    const reviews = this.requireReviews();
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const visibleFilter = { hotelId: hotel._id, isHidden: { $ne: true } };
    const reviewCount = await reviews.countDocuments(visibleFilter).exec();
    const totalPages = reviewCount === 0 ? 0 : Math.ceil(reviewCount / limit);
    const items = reviewCount === 0
      ? []
      : await reviews
        .find(visibleFilter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit);
    const authorNames = await this.publicReviewAuthorNames(items);
    return {
      averageRating: reviewCount === 0 ? null : hotel.averageRating ?? null,
      reviewCount,
      items: items.map((review) => toPublicReview(review, authorNames.get(review.userId.toString()) ?? 'Deleted user')),
      total: reviewCount,
      page,
      limit,
      totalPages,
    };
  }

  async findOwnedReview(reviewId: string, actor: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(reviewId)) throw new NotFoundException('Review not found');
    const review = await this.requireReviews().findOne({
      _id: new Types.ObjectId(reviewId),
      userId: new Types.ObjectId(actor.id),
    }).exec();
    if (!review) throw new NotFoundException('Review not found');
    const reply = review.reply;
    return {
      id: review._id.toString(),
      authorName: actor.name,
      rating: review.rating,
      text: review.text ?? '',
      createdAt: (review.get('createdAt') as Date).toISOString(),
      reply: reply?.text ? { text: reply.text, createdAt: new Date(reply.createdAt).toISOString() } : null,
    };
  }

  /** Public hotel details (HTL-02). Profile data is required; policy, reviews and rooms are included only when stored. */
  async getDetails(hotelId: string, query: HotelDetailsQueryDto = {}): Promise<HotelDetailsResponseDto> {
    const hotel = await this.findHotel(hotelId);
    const location = await this.resolveStoredLocation(hotel);
    const stay = this.stayDates(query);
    const [reviewSummary, roomAvailability] = await Promise.all([
      this.reviewSummary(hotel._id),
      this.roomAvailabilityFor(hotel._id.toString(), stay),
    ]);
    const tiers = [...(hotel.cancellationPolicy?.tiers ?? [])].sort(
      (left, right) => right.daysBeforeCheckIn - left.daysBeforeCheckIn,
    );

    return {
      ...toHotelResponse(hotel, location),
      checkInTime: hotel.checkInTime ?? null,
      checkOutTime: hotel.checkOutTime ?? null,
      cancellationPolicy: {
        configured: hotel.cancellationPolicy !== null && hotel.cancellationPolicy !== undefined,
        tiers: tiers.map((tier) => ({
          daysBeforeCheckIn: tier.daysBeforeCheckIn,
          refundPercentage: tier.refundPercentage,
        })),
      },
      averageRating: reviewSummary.averageRating,
      reviewCount: reviewSummary.reviewCount,
      reviews: reviewSummary.reviews,
      roomAvailability,
    };
  }

  /**
   * Standard check-in and check-out for booking summaries and payment policy displays (HTL-09).
   * Returns nulls until a moderator saves times. Does not invent a default clock time.
   */
  async standardTimes(hotelId: string): Promise<HotelStandardTimesDto> {
    const hotel = await this.findHotel(hotelId);
    return toStandardTimes(hotel);
  }

  /**
   * Hotel-moderator-only (enforced by the controller). Replaces both standard times.
   * Check-out may be earlier than check-in because it belongs to the following day.
   */
  async setStandardTimes(
    actor: AuthenticatedUser,
    hotelId: string,
    input: SetHotelStandardTimesDto,
  ): Promise<HotelStandardTimesDto> {
    const hotels = this.requireHotels();
    if (!Types.ObjectId.isValid(hotelId)) throw hotelNotFound();
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    assertClockTime('checkInTime', input.checkInTime);
    assertClockTime('checkOutTime', input.checkOutTime);
    await this.findHotel(hotelId);
    const updated = await hotels.findByIdAndUpdate(
      hotelId,
      { $set: { checkInTime: input.checkInTime, checkOutTime: input.checkOutTime } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) throw hotelNotFound();
    return toStandardTimes(updated);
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

  private stayDates(query: HotelDetailsQueryDto): { checkIn: string; checkOut: string } | undefined {
    if (query.checkIn === undefined && query.checkOut === undefined) return undefined;
    if (query.checkIn === undefined) invalid('checkIn', 'Provide both checkIn and checkOut');
    if (query.checkOut === undefined) invalid('checkOut', 'Provide both checkIn and checkOut');
    if (!isCalendarDate(query.checkIn)) invalid('checkIn', 'checkIn must be a real calendar date');
    if (!isCalendarDate(query.checkOut)) invalid('checkOut', 'checkOut must be a real calendar date');
    if (query.checkOut <= query.checkIn) invalid('checkOut', 'checkOut must be after checkIn');
    return { checkIn: query.checkIn, checkOut: query.checkOut };
  }

  private async reviewSummary(hotelId: Types.ObjectId): Promise<Pick<HotelDetailsResponseDto, 'averageRating' | 'reviewCount' | 'reviews'>> {
    if (!this.reviews) return { averageRating: null, reviewCount: 0, reviews: [] };
    const id = new Types.ObjectId(hotelId);
    const match = { hotelId: id, isHidden: { $ne: true } };
    const [stats] = await this.reviews.aggregate<{ averageRating: number; reviewCount: number }>([
      { $match: match },
      { $group: { _id: null, averageRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } },
    ]);
    const items = await this.reviews
      .find(match)
      .sort({ createdAt: -1, _id: -1 })
      .limit(HOTEL_REVIEW_PREVIEW_LIMIT);
    const authorNames = await this.publicReviewAuthorNames(items);
    return {
      averageRating: stats ? Math.round(stats.averageRating * 10) / 10 : null,
      reviewCount: stats?.reviewCount ?? 0,
      reviews: items.map((review) => toPublicReview(review, authorNames.get(review.userId.toString()) ?? 'Deleted user')),
    };
  }

  private async publicReviewAuthorNames(items: HotelReviewDocument[]): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    if (!items.length || !this.users) return names;
    const ids = [...new Set(items.map((review) => review.userId.toString()))];
    const authors = await this.users.find({ _id: { $in: ids } }).select('_id name status').lean().exec();
    for (const author of authors) {
      const id = String(author._id);
      names.set(id, publicAuthorLabel(author.name ?? '', author.status));
    }
    return names;
  }

  private async roomAvailabilityFor(
    hotelId: string,
    stay: { checkIn: string; checkOut: string } | undefined,
  ): Promise<HotelDetailsResponseDto['roomAvailability']> {
    if (!stay) return { status: 'dates-required' };
    if (!this.roomAvailability) return { status: 'unavailable', checkIn: stay.checkIn, checkOut: stay.checkOut };
    const rooms = await this.roomAvailability.roomsForStay(hotelId, stay.checkIn, stay.checkOut);
    return { status: 'ready', checkIn: stay.checkIn, checkOut: stay.checkOut, rooms };
  }

  private requireReviews(): Model<HotelReview> {
    if (!this.reviews) {
      throw new ServiceUnavailableException('Hotel reviews are unavailable because the database is not configured');
    }
    return this.reviews;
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

function toPublicReview(review: HotelReviewDocument, authorName: string): HotelReviewItemResponseDto {
  const reply = review.reply;
  return {
    id: review._id.toString(),
    authorName,
    rating: review.rating,
    text: review.text ?? '',
    createdAt: (review.get('createdAt') as Date).toISOString(),
    reply: reply?.text
      ? { text: reply.text, createdAt: new Date(reply.createdAt).toISOString() }
      : null,
  };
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

function toStandardTimes(hotel: Pick<Hotel, 'checkInTime' | 'checkOutTime'>): HotelStandardTimesDto {
  return {
    checkInTime: hotel.checkInTime ?? null,
    checkOutTime: hotel.checkOutTime ?? null,
  };
}

function assertClockTime(field: 'checkInTime' | 'checkOutTime', value: string): void {
  if (typeof value !== 'string' || !HOTEL_CLOCK_TIME.test(value)) invalid(field, hotelClockTimeMessage(field));
}

function isCalendarDate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number);
  if (!year || !month || !day) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
