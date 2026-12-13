import {
  Inject,
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ClientSession, Model, Types } from 'mongoose';
import { FLIGHT_CLOCK, systemFlightClock } from '../flights/flight-clock';
import type { FlightClock } from '../flights/flight-clock';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import type {
  FlightBookingNotificationSource,
  FlightBookingEditGuard,
  FlightSeatHoldReleaser,
} from '../flights/flight-booking-integration';
import { FlightBookingStatus } from './flight-booking-status';
import { FlightBooking } from './schemas/flight-booking.schema';

@Injectable()
export class FlightSeatHoldService
  implements FlightSeatHoldReleaser, FlightBookingNotificationSource, FlightBookingEditGuard
{
  private readonly logger = new Logger(FlightSeatHoldService.name);

  constructor(
    private readonly inventory: FlightInventoryService,
    @Optional()
    @InjectModel(FlightBooking.name)
    private readonly bookings?: Model<FlightBooking>,
    @Optional()
    @Inject(FLIGHT_CLOCK)
    private readonly clock: FlightClock = systemFlightClock,
  ) {}

  /** Scheduler entry point: expiration continues without a user opening a booking. */
  @Cron(CronExpression.EVERY_MINUTE, {
    waitForCompletion: true,
  })
  async expireDueHolds(): Promise<number> {
    const bookings = this.requireBookings();
    const due = await bookings
      .find({
        status: FlightBookingStatus.PendingPayment,
        holdExpiresAt: { $lte: this.clock.now() },
      })
      .select('_id')
      .sort({ holdExpiresAt: 1 })
      .limit(100)
      .lean()
      .exec();
    let expired = 0;
    for (const booking of due)
      if (await this.expireBooking(booking._id)) expired += 1;
    return expired;
  }

  /** FLT-05 cabin edits call this before changing totalSeats. */
  async releaseExpiredHolds(flightId: string): Promise<void> {
    const bookings = this.requireBookings();
    if (!Types.ObjectId.isValid(flightId)) return;
    const due = await bookings
      .find({
        status: FlightBookingStatus.PendingPayment,
        holdExpiresAt: { $lte: this.clock.now() },
        $or: [
          { flightId: new Types.ObjectId(flightId) },
          { returnFlightId: new Types.ObjectId(flightId) },
        ],
      })
      .select('_id')
      .sort({ holdExpiresAt: 1 })
      .lean()
      .exec();
    for (const booking of due) await this.expireBooking(booking._id);
  }

  async listConfirmedBookings(
    flightId: string,
  ): Promise<{ bookingId: string; userId: string }[]> {
    if (!Types.ObjectId.isValid(flightId)) return [];
    const id = new Types.ObjectId(flightId);
    const confirmed = await this.requireBookings()
      .find({
        status: FlightBookingStatus.Confirmed,
        $or: [{ flightId: id }, { returnFlightId: id }],
      })
      .select('_id userId')
      .lean()
      .exec();
    return confirmed.map((booking) => ({
      bookingId: booking._id.toString(),
      userId: booking.userId.toString(),
    }));
  }

  async hasAnyBooking(flightId: string, session?: ClientSession): Promise<boolean> {
    if (!Types.ObjectId.isValid(flightId)) return false;
    const id = new Types.ObjectId(flightId);
    return this.requireBookings().exists({
      $or: [{ flightId: id }, { returnFlightId: id }],
    }).session(session ?? null).exec().then(Boolean);
  }

  async expireBooking(bookingId: Types.ObjectId): Promise<boolean> {
    const bookings = this.requireBookings();
    const session = await bookings.db.startSession();
    let expired = false;
    try {
      await session.withTransaction(async () => {
        const now = this.clock.now();
        const booking = await bookings.findOneAndUpdate(
          {
            _id: bookingId,
            status: FlightBookingStatus.PendingPayment,
            holdExpiresAt: { $lte: now },
          },
          {
            $set: {
              status: FlightBookingStatus.Expired,
              expiredAt: now,
              closeReason: null,
            },
          },
          { session, returnDocument: 'before' },
        );
        if (!booking) return;
        await this.releaseBookingInventory(booking, session);
        expired = true;
      });
      return expired;
    } catch (error) {
      this.logger.error(
        `Could not expire flight booking ${bookingId.toString()}`,
      );
      throw error;
    } finally {
      await session.endSession();
    }
  }

  async releaseBookingInventory(
    booking: Pick<
      FlightBooking,
      'flightId' | 'cabinId' | 'seats' | 'returnFlightId' | 'returnCabinId'
    >,
    session?: ClientSession,
  ) {
    await this.inventory.releaseHeldSeats(
      booking.flightId.toString(),
      booking.cabinId.toString(),
      booking.seats,
      session,
    );
    if (booking.returnFlightId && booking.returnCabinId) {
      await this.inventory.releaseHeldSeats(
        booking.returnFlightId.toString(),
        booking.returnCabinId.toString(),
        booking.seats,
        session,
      );
    }
  }

  private requireBookings(): Model<FlightBooking> {
    if (!this.bookings)
      throw new ServiceUnavailableException(
        'Flight bookings are unavailable because the database is not configured',
      );
    return this.bookings;
  }
}
