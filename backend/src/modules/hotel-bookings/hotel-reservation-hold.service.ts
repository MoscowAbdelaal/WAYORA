import {
  Inject,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import { HOTEL_SEARCH_CLOCK, type HotelSearchClock } from '../hotels/hotel-search.service';
import { HotelRoom } from '../hotels/schemas/hotel-room.schema';
import { assertHotelReservationTransition } from './hotel-reservation-lifecycle';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation } from './schemas/hotel-reservation.schema';

/**
 * Moves unpaid hotel holds to Expired and releases every room on that reservation (HTL-18).
 * Payment confirmation is PAY-01 and must win only while the reservation is still
 * Pending Payment with `holdExpiresAt` in the future. This job does not confirm or charge.
 */
@Injectable()
export class HotelReservationHoldService {
  private readonly logger = new Logger(HotelReservationHoldService.name);

  constructor(
    @Optional() @InjectModel(HotelReservation.name) private readonly reservations?: Model<HotelReservation>,
    @Optional() @InjectModel(HotelRoom.name) private readonly rooms?: Model<HotelRoom>,
    @Optional() @Inject(HOTEL_SEARCH_CLOCK) private readonly clock?: HotelSearchClock,
  ) {}

  /** Scheduler entry point. A failed reservation stays Pending Payment and is retried next minute. */
  @Cron(CronExpression.EVERY_MINUTE, { name: 'hotel-reservation-hold', waitForCompletion: true })
  async expireDueHolds(): Promise<number> {
    const due = await this.requireReservations().find({
      status: HotelReservationStatus.PendingPayment,
      holdExpiresAt: { $lte: this.now() },
    }).select('_id').sort({ holdExpiresAt: 1 }).limit(100).lean().exec();
    let expired = 0;
    for (const reservation of due) {
      try {
        if (await this.expireReservation(reservation._id)) expired += 1;
      } catch (error) {
        this.logger.error(`Could not expire hotel reservation ${reservation._id.toString()}`);
        this.logger.error(error instanceof Error ? error.message : 'Unknown expiration error');
      }
    }
    return expired;
  }

  /**
   * Expires one reservation when it is still an unpaid hold whose deadline has passed.
   * A repeated call, or a call that loses to payment confirmation, changes nothing.
   */
  async expireReservation(reservationId: Types.ObjectId): Promise<boolean> {
    const reservations = this.requireReservations();
    const session = await reservations.db.startSession();
    let expired = false;
    try {
      await session.withTransaction(async () => {
        expired = false;
        const now = this.now();
        assertHotelReservationTransition(HotelReservationStatus.PendingPayment, HotelReservationStatus.Expired);
        const reservation = await reservations.findOneAndUpdate(
          {
            _id: reservationId,
            status: HotelReservationStatus.PendingPayment,
            holdExpiresAt: { $lte: now },
          },
          { $set: { status: HotelReservationStatus.Expired, expiredAt: now } },
          { session, returnDocument: 'before' },
        );
        if (!reservation) return;
        const roomIds = reservation.rooms.map((room) => room.roomId);
        const released = await this.requireRooms().updateMany(
          { _id: { $in: roomIds } },
          { $pull: { heldStays: { reservationId } } },
          { session },
        ).exec();
        if (!roomIds.length || released.modifiedCount !== roomIds.length) {
          throw new Error('The held rooms could not all be released');
        }
        expired = true;
      });
      return expired;
    } finally {
      await session.endSession();
    }
  }

  private now(): Date {
    return (this.clock ?? (() => new Date()))();
  }

  private requireReservations(): Model<HotelReservation> {
    if (!this.reservations) {
      throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    }
    return this.reservations;
  }

  private requireRooms(): Model<HotelRoom> {
    if (!this.rooms) {
      throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    }
    return this.rooms;
  }
}
