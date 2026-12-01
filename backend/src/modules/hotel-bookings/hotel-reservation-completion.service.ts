import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import { HOTEL_SEARCH_CLOCK, type HotelSearchClock } from '../hotels/hotel-search.service';
import { utcCalendarDate } from '../hotels/hotel-stay-availability';
import { assertHotelReservationTransition } from './hotel-reservation-lifecycle';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation } from './schemas/hotel-reservation.schema';

/**
 * Moves a Confirmed reservation to Completed once its check-out date is today or earlier in UTC (HTL-23).
 * Check-out is not a night, matching the past-reservation grouping. Pending Payment, Cancelled, Expired,
 * and already Completed reservations are left unchanged. Repeating the job changes nothing.
 */
@Injectable()
export class HotelReservationCompletionService {
  private readonly logger = new Logger(HotelReservationCompletionService.name);

  constructor(
    @Optional() @InjectModel(HotelReservation.name) private readonly reservations?: Model<HotelReservation>,
    @Optional() @Inject(HOTEL_SEARCH_CLOCK) private readonly clock?: HotelSearchClock,
  ) {}

  /** Scheduler entry point. A failed reservation stays Confirmed and is retried next minute. */
  @Cron(CronExpression.EVERY_MINUTE, { name: 'hotel-reservation-completion', waitForCompletion: true })
  async completeDueStays(): Promise<number> {
    const today = this.today();
    const due = await this.requireReservations().find({
      status: HotelReservationStatus.Confirmed,
      checkOut: { $lte: today },
    }).select('_id').sort({ checkOut: 1 }).limit(100).lean().exec();
    let completed = 0;
    for (const reservation of due) {
      try {
        if (await this.completeReservation(reservation._id, today)) completed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Hotel reservation completion failed';
        this.logger.error(`Hotel reservation ${String(reservation._id)} was not completed: ${message}`);
      }
    }
    return completed;
  }

  /**
   * Completes one Confirmed reservation when its check-out date has been reached.
   * Returns false when the reservation is not eligible, including when it is already Completed.
   */
  async completeReservation(reservationId: Types.ObjectId | string, today = this.today()): Promise<boolean> {
    if (!Types.ObjectId.isValid(reservationId)) return false;
    assertHotelReservationTransition(HotelReservationStatus.Confirmed, HotelReservationStatus.Completed);
    const updated = await this.requireReservations().updateOne(
      {
        _id: new Types.ObjectId(reservationId),
        status: HotelReservationStatus.Confirmed,
        checkOut: { $lte: today },
      },
      { $set: { status: HotelReservationStatus.Completed, completedAt: this.now() } },
    ).exec();
    return updated.modifiedCount === 1;
  }

  private requireReservations(): Model<HotelReservation> {
    if (!this.reservations) throw new Error('Hotel reservations are unavailable because the database is not configured.');
    return this.reservations;
  }

  private now(): Date {
    return this.clock ? this.clock() : new Date();
  }

  private today(): string {
    return utcCalendarDate(this.now());
  }
}
