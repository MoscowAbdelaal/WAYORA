import { Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { HOTEL_SEARCH_CLOCK, type HotelSearchClock } from '../hotels/hotel-search.service';
import {
  HOTEL_ROOM_RESERVATION_GUARD,
  type ActiveHotelReservationStatus,
  type HotelRoomReservationGuard,
} from '../hotels/hotel-room-reservation-guard';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation } from './schemas/hotel-reservation.schema';
import type { HotelRoomStatusReservation, HotelRoomStatusReservations } from '../hotels/hotel-room-status';

/**
 * Reservation authority used by room management and hotel search.
 * Confirmed stays and Pending Payment holds whose deadline is still ahead claim the room.
 */
@Injectable()
export class HotelReservationGuard implements HotelRoomReservationGuard, HotelRoomStatusReservations {
  private readonly tails = new Map<string, Promise<void>>();

  constructor(
    @Optional() @InjectModel(HotelReservation.name) private readonly reservations?: Model<HotelReservation>,
    @Optional() @Inject(HOTEL_SEARCH_CLOCK) private readonly clock?: HotelSearchClock,
  ) {}

  async withInventoryLock<T>(roomId: string, operation: () => Promise<T>): Promise<T> {
    const previous = this.tails.get(roomId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = previous.then(() => current, () => current);
    this.tails.set(roomId, tail);
    await previous.catch(() => undefined);
    try {
      return await operation();
    } finally {
      release();
      if (this.tails.get(roomId) === tail) this.tails.delete(roomId);
    }
  }

  /** Lock every room in id order so a multi-room hold cannot deadlock with another hold. */
  lockAll<T>(roomIds: readonly string[], operation: () => Promise<T>): Promise<T> {
    const ordered = [...new Set(roomIds)].sort();
    const acquire = (index: number): Promise<T> =>
      index >= ordered.length ? operation() : this.withInventoryLock(ordered[index], () => acquire(index + 1));
    return acquire(0);
  }

  async activeOverlapStatus(roomId: string, startDate: string, endDate: string): Promise<ActiveHotelReservationStatus | undefined> {
    const reservation = await this.findClaim(roomId, startDate, endDate);
    return reservation ? claimStatus(reservation.status) : undefined;
  }

  async hasConfirmedReservationOverlap(roomId: string, startDate: string, endDate: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(roomId)) return false;
    const found = await this.requireReservations().exists({
      'rooms.roomId': new Types.ObjectId(roomId),
      status: HotelReservationStatus.Confirmed,
      checkIn: { $lt: endDate },
      checkOut: { $gt: startDate },
    }).exec();
    return found !== null;
  }

  async hasActiveReservation(roomId: string): Promise<boolean> {
    return (await this.findClaim(roomId)) !== null;
  }

  async hasReservationHistory(roomId: string): Promise<boolean> {
    if (!Types.ObjectId.isValid(roomId)) return false;
    const found = await this.requireReservations().exists({ 'rooms.roomId': new Types.ObjectId(roomId) }).exec();
    return found !== null;
  }

  async reservationsForRange(hotelId: string, startDate: string, endDate: string): Promise<HotelRoomStatusReservation[]> {
    if (!Types.ObjectId.isValid(hotelId)) return [];
    const now = (this.clock ?? (() => new Date()))();
    const records = await this.requireReservations().find({
      hotelId: new Types.ObjectId(hotelId),
      checkIn: { $lt: endDate },
      checkOut: { $gt: startDate },
      $or: [
        { status: HotelReservationStatus.Confirmed },
        { status: HotelReservationStatus.PendingPayment, holdExpiresAt: { $gt: now } },
      ],
    }).select('rooms.roomId bookingReference').lean().exec();
    return records.flatMap((record) => record.rooms.map((room): HotelRoomStatusReservation => ({
      roomId: room.roomId.toString(),
      reservationReference: record.bookingReference,
    })));
  }

  private async findClaim(roomId: string, startDate?: string, endDate?: string): Promise<{ status: HotelReservationStatus } | null> {
    if (!Types.ObjectId.isValid(roomId)) return null;
    const now = (this.clock ?? (() => new Date()))();
    const dateFilter = startDate !== undefined && endDate !== undefined
      ? { checkIn: { $lt: endDate }, checkOut: { $gt: startDate } }
      : {};
    return this.requireReservations().findOne({
      'rooms.roomId': new Types.ObjectId(roomId),
      ...dateFilter,
      $or: [
        { status: HotelReservationStatus.Confirmed },
        { status: HotelReservationStatus.PendingPayment, holdExpiresAt: { $gt: now } },
      ],
    }).select('status').lean().exec();
  }

  private requireReservations(): Model<HotelReservation> {
    if (!this.reservations) {
      throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    }
    return this.reservations;
  }
}

export const hotelReservationGuardProvider = {
  provide: HOTEL_ROOM_RESERVATION_GUARD,
  useExisting: HotelReservationGuard,
};

function claimStatus(status: HotelReservationStatus): ActiveHotelReservationStatus {
  return status === HotelReservationStatus.Confirmed ? 'Confirmed' : 'Pending Payment';
}
