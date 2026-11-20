import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { UserRole } from '../auth/schemas/user.schema';
import { HotelsService } from '../hotels/hotels.service';
import { ItinerariesService } from '../itineraries/itineraries.service';
import { AddFavouriteDto } from './dto/add-favourite.dto';
import { Favourite, FavouriteItemType } from './schemas/favourite.schema';

@Injectable()
export class FavouritesService {
  constructor(
    @Optional() @InjectModel(Favourite.name) private readonly favourites?: Model<Favourite>,
    @Optional() private readonly hotels?: HotelsService,
    @Optional() private readonly itineraries?: ItinerariesService,
  ) {}

  async add(userId: string, role: UserRole, input: AddFavouriteDto) {
    this.assertRegisteredUser(role);
    if (!Types.ObjectId.isValid(input.itemId)) throw new BadRequestException('itemId must be a valid MongoDB ObjectId');
    const itemId = new Types.ObjectId(input.itemId);
    const item = await this.loadAccessibleItem(input.itemType, itemId.toString());
    try {
      const favourite = await this.requireFavourites().create({ userId: new Types.ObjectId(userId), itemType: input.itemType, itemId });
      return this.toResponse(favourite, item);
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new ConflictException('This item is already in your favourites');
      throw error;
    }
  }

  async list(userId: string, role: UserRole) {
    this.assertRegisteredUser(role);
    const records = await this.requireFavourites().find({ userId }).sort({ createdAt: -1 }).lean().exec();
    const favourites = await Promise.all(records.map(async (record) => {
      const item = await this.resolveItem(record.itemType, record.itemId);
      return this.toResponse(record, item);
    }));
    return { favourites };
  }

  async remove(userId: string, role: UserRole, favouriteId: string) {
    this.assertRegisteredUser(role);
    if (!Types.ObjectId.isValid(favouriteId)) throw new NotFoundException('Favourite not found');
    const deleted = await this.requireFavourites().findOneAndDelete({ _id: favouriteId, userId });
    if (!deleted) throw new NotFoundException('Favourite not found');
    return { message: 'Favourite removed successfully' };
  }

  private async resolveItem(type: FavouriteItemType, id: Types.ObjectId): Promise<Record<string, unknown> | null> {
    try {
      return await this.loadAccessibleItem(type, id.toString());
    } catch (error) {
      if (error instanceof NotFoundException) return null;
      throw error;
    }
  }

  /** Delegates to the canonical public resource services so favourites cannot bypass visibility rules. */
  private async loadAccessibleItem(type: FavouriteItemType, id: string): Promise<Record<string, unknown>> {
    if (type === FavouriteItemType.Hotel) {
      if (!this.hotels) throw new ServiceUnavailableException('Hotel favourites are unavailable because the hotel module is not configured');
      return this.hotels.findById(id) as unknown as Record<string, unknown>;
    }
    if (!this.itineraries) throw new ServiceUnavailableException('Itinerary favourites are unavailable because the itinerary module is not configured');
    return this.itineraries.findById(id) as unknown as Record<string, unknown>;
  }

  private toResponse(record: any, item: Record<string, unknown> | null) {
    return { id: record._id.toString(), itemType: record.itemType, itemId: record.itemId.toString(), item, createdAt: new Date(record.createdAt).toISOString() };
  }

  private assertRegisteredUser(role: UserRole) {
    if (role !== UserRole.RegisteredUser) throw new NotFoundException('Favourites not found');
  }
  private requireFavourites(): Model<Favourite> {
    if (!this.favourites) throw new ServiceUnavailableException('Favourites are unavailable because the database is not configured');
    return this.favourites;
  }
}
function isDuplicateKeyError(error: unknown): boolean { return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000; }
