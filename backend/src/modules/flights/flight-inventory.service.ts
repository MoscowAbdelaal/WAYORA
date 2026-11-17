import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { assertFlightAllows, bookableFlightFilter } from './flight-status';
import { Flight } from './schemas/flight.schema';

/**
 * Atomic seat-inventory operations on a flight's embedded cabins, for the booking module to call:
 * FLT-22 `reserveSeats` when creating a Pending Payment booking, FLT-23 `confirmHeldSeats` when payment
 * succeeds. Both include bookableFlightFilter(now) in the same conditional update, so a Cancelled flight,
 * or one whose departure time has been reached (FLT-30), can never receive new holds or confirmations, even
 * racing a cancellation (FLT-06) or the departure instant.
 */
@Injectable()
export class FlightInventoryService {
  constructor(
    @Optional()
    @InjectModel(Flight.name)
    private readonly flights?: Model<Flight>,
    @Optional()
    @Inject(FLIGHT_CLOCK)
    private readonly clock: FlightClock = systemFlightClock,
  ) {}

  /** Holds `seats` in a cabin if enough remain (totalSeats - bookedSeats - heldSeats). */
  async reserveSeats(
    flightId: string,
    cabinId: string,
    seats: number,
    session?: ClientSession,
  ): Promise<void> {
    const ids = this.parseIds(flightId, cabinId);
    const now = this.clock.now();
    const updated = await this.requireFlights().findOneAndUpdate(
      {
        _id: ids.flight,
        ...bookableFlightFilter(now),
        $expr: cabinMatches(ids.cabin, {
          $gte: [
            {
              $subtract: [
                '$$cabin.totalSeats',
                {
                  $add: [
                    { $ifNull: ['$$cabin.bookedSeats', 0] },
                    { $ifNull: ['$$cabin.heldSeats', 0] },
                  ],
                },
              ],
            },
            seats,
          ],
        }),
      },
      { $inc: { 'cabins.$[cabin].heldSeats': seats } },
      {
        arrayFilters: [{ 'cabin._id': ids.cabin }],
        session,
        returnDocument: 'after',
      },
    );
    if (!updated)
      await this.explainRejection(
        ids,
        now,
        session,
        'Not enough seats are available in this cabin',
      );
  }

  /** Converts `seats` held seats into booked seats when a booking is confirmed. */
  async confirmHeldSeats(
    flightId: string,
    cabinId: string,
    seats: number,
    session?: ClientSession,
  ): Promise<void> {
    const ids = this.parseIds(flightId, cabinId);
    const now = this.clock.now();
    const updated = await this.requireFlights().findOneAndUpdate(
      {
        _id: ids.flight,
        ...bookableFlightFilter(now),
        $expr: cabinMatches(ids.cabin, {
          $gte: [{ $ifNull: ['$$cabin.heldSeats', 0] }, seats],
        }),
      },
      {
        $inc: {
          'cabins.$[cabin].heldSeats': -seats,
          'cabins.$[cabin].bookedSeats': seats,
        },
      },
      {
        arrayFilters: [{ 'cabin._id': ids.cabin }],
        session,
        returnDocument: 'after',
      },
    );
    if (!updated)
      await this.explainRejection(
        ids,
        now,
        session,
        'These seats are not held on this flight',
      );
  }

  /** Releases an expired or cancelled hold in the caller's booking transaction. */
  async releaseHeldSeats(
    flightId: string,
    cabinId: string,
    seats: number,
    session?: ClientSession,
  ): Promise<void> {
    await this.adjustSeats(flightId, cabinId, seats, 'heldSeats', session);
  }

  /** Releases confirmed inventory for a round trip whose other flight was cancelled. */
  async releaseBookedSeats(
    flightId: string,
    cabinId: string,
    seats: number,
    session?: ClientSession,
  ): Promise<void> {
    await this.adjustSeats(flightId, cabinId, seats, 'bookedSeats', session);
  }

  private async adjustSeats(
    flightId: string,
    cabinId: string,
    seats: number,
    counter: 'heldSeats' | 'bookedSeats',
    session?: ClientSession,
  ): Promise<void> {
    const ids = this.parseIds(flightId, cabinId);
    const updated = await this.requireFlights().findOneAndUpdate(
      {
        _id: ids.flight,
        $expr: cabinMatches(ids.cabin, {
          $gte: [{ $ifNull: [`$$cabin.${counter}`, 0] }, seats],
        }),
      },
      { $inc: { [`cabins.$[cabin].${counter}`]: -seats } },
      {
        arrayFilters: [{ 'cabin._id': ids.cabin }],
        session,
        returnDocument: 'after',
      },
    );
    if (!updated)
      throw new ConflictException(
        `The flight ${counter} changed before they could be released`,
      );
  }

  private async explainRejection(
    ids: { flight: Types.ObjectId; cabin: Types.ObjectId },
    now: Date,
    session: ClientSession | undefined,
    shortageMessage: string,
  ): Promise<never> {
    const flight = await this.requireFlights()
      .findById(ids.flight)
      .select('status departureTime cabins._id')
      .session(session ?? null);
    if (!flight) throw new NotFoundException('Flight not found');
    assertFlightAllows(flight, 'book', now);
    if (!flight.cabins.some((cabin) => cabin._id.equals(ids.cabin)))
      throw new NotFoundException('Cabin not found');
    throw new ConflictException(shortageMessage);
  }

  private parseIds(flightId: string, cabinId: string) {
    if (!Types.ObjectId.isValid(flightId))
      throw new NotFoundException('Flight not found');
    if (!Types.ObjectId.isValid(cabinId))
      throw new NotFoundException('Cabin not found');
    return {
      flight: new Types.ObjectId(flightId),
      cabin: new Types.ObjectId(cabinId),
    };
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights) {
      throw new ServiceUnavailableException(
        'Flight inventory is unavailable because the database is not configured',
      );
    }
    return this.flights;
  }
}

/** True when the cabin with `cabinId` satisfies `condition` (evaluated with `$$cabin`). */
function cabinMatches(
  cabinId: Types.ObjectId,
  condition: Record<string, unknown>,
) {
  return {
    $anyElementTrue: [
      {
        $map: {
          input: '$cabins',
          as: 'cabin',
          in: { $and: [{ $eq: ['$$cabin._id', cabinId] }, condition] },
        },
      },
    ],
  };
}
