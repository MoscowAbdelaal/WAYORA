import { ConflictException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { CreateHotelRoomDto } from './dto/create-hotel-room.dto';
import { HotelRoom, HotelRoomDocument } from './schemas/hotel-room.schema';
import { Hotel } from './schemas/hotel.schema';
import { HotelRoomResponseDto } from './dto/hotel-room-response.dto';

@Injectable()
export class HotelRoomsService {
  constructor(
    private readonly resourceAccess: ResourceAccessPolicy,
    private readonly currency: PlatformCurrencyService,
    @Optional() @InjectModel(HotelRoom.name) private readonly rooms?: Model<HotelRoom>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
  ) {}

  async create(actor: AuthenticatedUser, hotelId: string, input: CreateHotelRoomDto): Promise<HotelRoomResponseDto> {
    const rooms = this.requireRooms();
    if (!Types.ObjectId.isValid(hotelId)) throw hotelNotFound();
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    const hotel = await this.requireHotel(hotelId);
    if ((hotel.status ?? ProviderStatus.Active) !== ProviderStatus.Active) {
      throw new ConflictException('Deactivated hotels cannot add rooms');
    }
    const name = input.name.trim();
    const duplicate = await rooms.findOne({ hotelId: hotel._id, name }).select('_id').lean().exec();
    if (duplicate) throw new ConflictException('A room with this name already exists in this hotel');
    const currency = await this.currency.getCurrency();
    try {
      const room = await rooms.create({
        hotelId: hotel._id,
        name,
        type: input.type.trim(),
        beds: input.beds,
        maxOccupancy: input.maxOccupancy,
        pricePerNight: input.pricePerNight,
        currency,
      });
      return toResponse(room);
    } catch (error) {
      if (isDuplicateKeyError(error)) throw new ConflictException('A room with this name already exists in this hotel');
      throw error;
    }
  }

  async list(actor: AuthenticatedUser, hotelId: string): Promise<HotelRoomResponseDto[]> {
    const rooms = this.requireRooms();
    if (!Types.ObjectId.isValid(hotelId)) throw hotelNotFound();
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: await this.assignedHotelId(actor.id) },
      hotelId,
    );
    await this.requireHotel(hotelId);
    return (await rooms.find({ hotelId: new Types.ObjectId(hotelId) }).sort({ name: 1, _id: 1 }).exec()).map(toResponse);
  }

  private async requireHotel(hotelId: string): Promise<Hotel & { _id: Types.ObjectId }> {
    if (!this.hotels) throw new ServiceUnavailableException('Hotel rooms are unavailable because the database is not configured');
    const hotel = await this.hotels.findById(hotelId).exec();
    if (!hotel) throw hotelNotFound();
    return hotel as Hotel & { _id: Types.ObjectId };
  }

  private async assignedHotelId(userId: string): Promise<string | undefined> {
    if (!this.users) throw new ServiceUnavailableException('Hotel rooms are unavailable because the database is not configured');
    const user = await this.users.findById(userId).select('assignedProviderId').exec();
    return user?.assignedProviderId?.toString();
  }

  private requireRooms(): Model<HotelRoom> {
    if (!this.rooms) throw new ServiceUnavailableException('Hotel rooms are unavailable because the database is not configured');
    return this.rooms;
  }
}

function toResponse(room: HotelRoomDocument): HotelRoomResponseDto {
  return {
    id: room._id.toString(), hotelId: room.hotelId.toString(), name: room.name, type: room.type,
    beds: room.beds, maxOccupancy: room.maxOccupancy, pricePerNight: room.pricePerNight, currency: room.currency,
  };
}

function hotelNotFound(): NotFoundException {
  return new NotFoundException('Hotel not found');
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
