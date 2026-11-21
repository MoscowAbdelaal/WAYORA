import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import { FLIGHT_CLOCK, systemFlightClock } from '../flights/flight-clock';
import type { FlightClock } from '../flights/flight-clock';
import { Flight } from '../flights/schemas/flight.schema';
import { FlightBookingStatus } from './flight-booking-status';
import { FlightBooking } from './schemas/flight-booking.schema';

/**
 * Completes confirmed flight bookings once their final segment has arrived (GEN-11).
 * The conditional update makes the transition idempotent and safe against cancellation
 * or another completion worker running at the same time.
 */
@Injectable()
export class FlightBookingCompletionService {
  private readonly logger = new Logger(FlightBookingCompletionService.name);

  constructor(
    @Optional() @InjectModel(FlightBooking.name) private readonly bookings?: Model<FlightBooking>,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, { name: 'flight-booking-completion', waitForCompletion: true })
  async completeDueBookings(): Promise<number> {
    const bookings = this.requireBookings();
    const due = await bookings.find({ status: FlightBookingStatus.Confirmed })
      .select('_id flightId returnFlightId')
      .sort({ createdAt: 1 })
      .limit(100)
      .lean()
      .exec();
    let completed = 0;
    for (const booking of due) {
      try {
        if (await this.completeBooking(booking._id)) completed += 1;
      } catch (error) {
        this.logger.error(`Could not complete flight booking ${String(booking._id)}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
    return completed;
  }

  /** Completes one booking only when every segment has arrived. */
  async completeBooking(bookingId: Types.ObjectId | string, now = this.clock.now()): Promise<boolean> {
    if (!Types.ObjectId.isValid(bookingId)) return false;
    const bookings = this.requireBookings();
    const flights = this.requireFlights();
    const booking = await bookings.findOne({ _id: new Types.ObjectId(bookingId), status: FlightBookingStatus.Confirmed })
      .select('flightId returnFlightId')
      .lean()
      .exec();
    if (!booking) return false;
    const ids = [booking.flightId, ...(booking.returnFlightId ? [booking.returnFlightId] : [])];
    const segments = await flights.find({ _id: { $in: ids } }).select('_id arrivalTime').lean().exec();
    if (segments.length !== ids.length) return false;
    const latestArrival = Math.max(...segments.map((flight) => flight.arrivalTime.getTime()));
    if (latestArrival > now.getTime()) return false;
    const result = await bookings.updateOne(
      { _id: booking._id, status: FlightBookingStatus.Confirmed },
      { $set: { status: FlightBookingStatus.Completed, completedAt: now } },
    ).exec();
    return result.modifiedCount === 1;
  }

  private requireBookings(): Model<FlightBooking> {
    if (!this.bookings) throw new Error('Flight bookings are unavailable because the database is not configured.');
    return this.bookings;
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights) throw new Error('Flights are unavailable because the database is not configured.');
    return this.flights;
  }
}
