import {
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { ProviderStatus } from '../common/provider-status';
import { Hotel } from '../modules/hotels/schemas/hotel.schema';
import { HotelsService } from '../modules/hotels/hotels.service';
import { PublicItineraryDetailDto } from './dto/public-itinerary.dto';
import {
  FavouriteItemDto,
  FavouriteItemMetadataDto,
  FavouriteListResponseDto,
} from './dto/favourite-response.dto';
import { ItinerariesService } from './itineraries.service';
import { Favourite, FavouriteType } from './schemas/favourite.schema';

@Injectable()
export class FavouritesService {
  constructor(
    @Optional()
    @InjectModel(Favourite.name)
    private readonly favourites?: Model<Favourite>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    private readonly hotelsService?: HotelsService,
    private readonly itineraries?: ItinerariesService,
  ) {}

  async saveHotel(
    actor: AuthenticatedUser,
    hotelId: string,
  ): Promise<FavouriteItemDto> {
    this.assertRegistered(actor);
    const id = objectId(hotelId, 'Hotel not found');
    const hotel = await this.requireHotels()
      .findOne({ _id: id, status: { $ne: ProviderStatus.Deactivated } })
      .select('_id')
      .lean()
      .exec();
    if (!hotel) throw new NotFoundException('Hotel not found');
    const favourite = await this.upsert(actor, FavouriteType.Hotel, id);
    return {
      ...this.toBase(favourite),
      item: await this.requireHotelsService().findById(hotelId),
    };
  }

  async saveItinerary(
    actor: AuthenticatedUser,
    itineraryId: string,
  ): Promise<FavouriteItemDto> {
    this.assertRegistered(actor);
    const id = objectId(itineraryId, 'Itinerary not found');
    const item = (await this.requireItineraries().publicDetail(
      id.toString(),
    )) as unknown as PublicItineraryDetailDto;
    const favourite = await this.upsert(actor, FavouriteType.Itinerary, id);
    return { ...this.toBase(favourite), item };
  }

  async list(actor: AuthenticatedUser): Promise<FavouriteListResponseDto> {
    this.assertRegistered(actor);
    const records = await this.requireFavourites()
      .find({ ownerId: new Types.ObjectId(actor.id) })
      .sort({ savedAt: -1, _id: -1 })
      .lean()
      .exec();
    const items = await Promise.all(
      records.map(async (record): Promise<FavouriteItemDto | undefined> => {
        try {
          const base = this.toBase(record);
          if (record.type === FavouriteType.Hotel) {
            const hotel = await this.requireHotels()
              .findOne({
                _id: record.itemId,
                status: { $ne: ProviderStatus.Deactivated },
              })
              .select('_id')
              .lean()
              .exec();
            if (!hotel) return undefined;
            return {
              ...base,
              item: await this.requireHotelsService().findById(
                record.itemId.toString(),
              ),
            };
          }
          const item = (await this.requireItineraries().publicDetail(
            record.itemId.toString(),
          )) as unknown as PublicItineraryDetailDto;
          return { ...base, item };
        } catch (error) {
          if (error instanceof NotFoundException) return undefined;
          throw error;
        }
      }),
    );
    return {
      items: items.filter(
        (item): item is FavouriteItemDto => item !== undefined,
      ),
    };
  }

  async remove(
    actor: AuthenticatedUser,
    type: string,
    itemId: string,
  ): Promise<{ removed: true }> {
    this.assertRegistered(actor);
    if (!Object.values(FavouriteType).includes(type as FavouriteType))
      throw new NotFoundException('Favourite not found');
    const id = objectId(itemId, 'Favourite not found');
    await this.requireFavourites()
      .deleteOne({
        ownerId: new Types.ObjectId(actor.id),
        type: type as FavouriteType,
        itemId: id,
      })
      .exec();
    return { removed: true };
  }

  private async upsert(
    actor: AuthenticatedUser,
    type: FavouriteType,
    itemId: Types.ObjectId,
  ) {
    try {
      const favourite = await this.requireFavourites()
        .findOneAndUpdate(
          { ownerId: new Types.ObjectId(actor.id), type, itemId },
          {
            $setOnInsert: {
              ownerId: new Types.ObjectId(actor.id),
              type,
              itemId,
            },
          },
          { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
        )
        .exec();
      if (!favourite)
        throw new ServiceUnavailableException('Favourite could not be saved');
      return favourite;
    } catch (error) {
      if (isDuplicateKey(error)) {
        const existing = await this.requireFavourites()
          .findOne({ ownerId: new Types.ObjectId(actor.id), type, itemId })
          .exec();
        if (existing) return existing;
      }
      throw error;
    }
  }

  private toBase(record: {
    _id: Types.ObjectId;
    type: FavouriteType;
    itemId: Types.ObjectId;
    savedAt: Date;
  }): FavouriteItemMetadataDto {
    return {
      id: record._id.toString(),
      type: record.type,
      itemId: record.itemId.toString(),
      savedAt: new Date(record.savedAt).toISOString(),
    };
  }

  private assertRegistered(actor: AuthenticatedUser): void {
    if (actor.role !== UserRole.RegisteredUser)
      throw new ForbiddenException(
        'Favourites are available to registered users only',
      );
  }

  private requireFavourites(): Model<Favourite> {
    if (!this.favourites)
      throw new ServiceUnavailableException(
        'Favourites are unavailable because the database is not configured',
      );
    return this.favourites;
  }

  private requireHotels(): Model<Hotel> {
    if (!this.hotels)
      throw new ServiceUnavailableException(
        'Hotels are unavailable because the database is not configured',
      );
    return this.hotels;
  }

  private requireHotelsService(): HotelsService {
    if (!this.hotelsService)
      throw new ServiceUnavailableException('Hotel details are unavailable');
    return this.hotelsService;
  }

  private requireItineraries(): ItinerariesService {
    if (!this.itineraries)
      throw new ServiceUnavailableException(
        'Itinerary details are unavailable',
      );
    return this.itineraries;
  }
}

function objectId(value: string, message: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(value)) throw new NotFoundException(message);
  return new Types.ObjectId(value);
}

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}
