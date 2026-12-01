import {
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { Hotel } from '../hotels/schemas/hotel.schema';
import {
  HotelModeratorReservationDto,
  HotelModeratorReservationListDto,
} from './dto/hotel-moderator-reservation.dto';
import { HotelReservation } from './schemas/hotel-reservation.schema';

type StoredReservation = HotelReservation & { _id: Types.ObjectId };

/**
 * Lists reservations for the hotel stored on the moderator's account (HTL-22).
 * The path hotel id is accepted only when it matches that assignment.
 */
@Injectable()
export class HotelModeratorReservationService {
  constructor(
    private readonly resourceAccess: ResourceAccessPolicy,
    @Optional() @InjectModel(HotelReservation.name) private readonly reservations?: Model<HotelReservation>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
  ) {}

  async list(actor: AuthenticatedUser, hotelId: string): Promise<HotelModeratorReservationListDto> {
    if (!Types.ObjectId.isValid(hotelId)) throw new NotFoundException('Hotel not found');
    const assignedHotelId = await this.assignedHotelId(actor.id);
    this.resourceAccess.assertHotelModeratorProfileAccess(
      { id: actor.id, role: actor.role, assignedProviderId: assignedHotelId },
      hotelId,
    );
    const hotel = await this.requireHotels().findById(assignedHotelId).select('_id').exec();
    if (!hotel) throw new NotFoundException('Hotel not found');
    const records = await this.requireReservations().find({ hotelId: hotel._id })
      .sort({ checkIn: 1, _id: 1 })
      .lean<StoredReservation[]>()
      .exec();
    return { items: records.map(toModeratorReservation) };
  }

  private async assignedHotelId(userId: string): Promise<string | undefined> {
    if (!this.users) {
      throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    }
    const user = await this.users.findById(userId).select('assignedProviderId').exec();
    return user?.assignedProviderId?.toString();
  }

  private requireHotels(): Model<Hotel> {
    if (!this.hotels) {
      throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    }
    return this.hotels;
  }

  private requireReservations(): Model<HotelReservation> {
    if (!this.reservations) {
      throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    }
    return this.reservations;
  }
}

function toModeratorReservation(record: StoredReservation): HotelModeratorReservationDto {
  return {
    id: record._id.toString(),
    bookingReference: record.bookingReference,
    status: record.status,
    checkIn: record.checkIn,
    checkOut: record.checkOut,
    rooms: record.rooms.map((room) => ({
      roomId: room.roomId.toString(),
      name: room.name,
      adults: room.adults,
      children: [...room.children],
    })),
  };
}
