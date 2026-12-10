import { InjectModel } from '@nestjs/mongoose';
import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { Types } from 'mongoose';
import type { Model, QueryFilter } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import type { AdminBookingFilters, AdminBookingReadRepository, AdminBookingRecord } from '../admin/booking-read-repository';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { HotelReservation } from './schemas/hotel-reservation.schema';

type StoredReservation = HotelReservation & { _id: Types.ObjectId };
type NamedRecord = { _id: Types.ObjectId; name: string };

/** Read-only ACC-17 projection over the authoritative hotel reservation collection. */
@Injectable()
export class HotelReservationAdminReadAdapter implements AdminBookingReadRepository {
  constructor(
    @Optional() @InjectModel(HotelReservation.name) private readonly reservations?: Model<HotelReservation>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
  ) {}

  count(filters: AdminBookingFilters): Promise<number> {
    return this.requireReservations().countDocuments(toQuery(filters)).exec();
  }

  async list(filters: AdminBookingFilters, options: { skip: number; limit: number }): Promise<AdminBookingRecord[]> {
    const records = await this.requireReservations()
      .find(toQuery(filters))
      .sort({ checkIn: -1, bookingReference: 1 })
      .skip(options.skip)
      .limit(options.limit)
      .lean<StoredReservation[]>()
      .exec();
    if (!records.length) return [];

    const userIds = [...new Set(records.map((record) => record.userId.toString()))].map((id) => new Types.ObjectId(id));
    const hotelIds = [...new Set(records.map((record) => record.hotelId.toString()))].map((id) => new Types.ObjectId(id));
    const [users, hotels] = await Promise.all([
      this.requireUsers().find({ _id: { $in: userIds } }).select('name').lean<NamedRecord[]>().exec(),
      this.requireHotels().find({ _id: { $in: hotelIds } }).select('name').lean<NamedRecord[]>().exec(),
    ]);
    const userNames = new Map(users.map((user) => [user._id.toString(), user.name]));
    const hotelNames = new Map(hotels.map((hotel) => [hotel._id.toString(), hotel.name]));

    return records.map((record) => ({
      bookingReference: record.bookingReference,
      user: { id: record.userId.toString(), name: userNames.get(record.userId.toString()) ?? 'Unavailable user' },
      provider: { id: record.hotelId.toString(), name: hotelNames.get(record.hotelId.toString()) ?? 'Unavailable hotel' },
      dates: {
        startDate: new Date(`${record.checkIn}T00:00:00.000Z`),
        endDate: new Date(`${record.checkOut}T00:00:00.000Z`),
      },
      amount: { value: record.totalAmount.value, currency: record.totalAmount.currency },
      status: record.status,
    }));
  }

  private requireReservations(): Model<HotelReservation> {
    if (!this.reservations) throw new ServiceUnavailableException('Hotel reservation storage is unavailable because the database is not configured');
    return this.reservations;
  }

  private requireHotels(): Model<Hotel> {
    if (!this.hotels) throw new ServiceUnavailableException('Hotel provider data is unavailable because the database is not configured');
    return this.hotels;
  }

  private requireUsers(): Model<User> {
    if (!this.users) throw new ServiceUnavailableException('User data is unavailable because the database is not configured');
    return this.users;
  }

}

function toQuery(filters: AdminBookingFilters): QueryFilter<HotelReservation> {
  const query: Record<string, unknown> = {};
  if (filters.status) query.status = filters.status;
  if (filters.dateFrom) query.checkOut = { $gte: filters.dateFrom.toISOString().slice(0, 10) };
  if (filters.dateTo) query.checkIn = { $lte: filters.dateTo.toISOString().slice(0, 10) };
  return query as QueryFilter<HotelReservation>;
}
