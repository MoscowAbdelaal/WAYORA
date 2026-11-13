import { ConflictException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { CabinType } from './cabin-type';
import { SeatMapResponseDto } from './dto/seat-map-response.dto';
import { PublicFlightRow, activeSeatAssignmentStages, publicFlightByIdStages } from './flight-availability.pipeline';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { Flight } from './schemas/flight.schema';
import { FlightSeatAssignment } from './schemas/flight-seat-assignment.schema';
import { SEAT_LETTERS, cabinSeatLayout, seatsRemovedByResize } from './seat-layout';

const CABIN_ORDER = Object.values(CabinType);

/**
 * Seat maps and seat-layout rules for seat selection (FLT-28, optional). Layouts are generated from each cabin's
 * totalSeats (seat-layout.ts); taken seats come from active seat assignments only, so expired or cancelled
 * bookings release their seats without explicit clean-up. Selecting seats (PATCH /api/flight-bookings/:id/seat)
 * builds on these rules once passenger records exist (FLT-19); see docs/architecture/flight-seat-selection.md.
 */
@Injectable()
export class FlightSeatsService {
  constructor(
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @InjectModel(FlightSeatAssignment.name) private readonly assignments?: Model<FlightSeatAssignment>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  /**
   * Every seat of every cabin with only an available flag. Same visibility as flight details (FLT-17): hidden,
   * unknown and malformed flights are one 404. "available" means no active booking holds the seat; it is not a
   * reservation, and selection rechecks it atomically.
   */
  async getSeatMap(flightId: string, now = this.clock.now()): Promise<SeatMapResponseDto> {
    if (!Types.ObjectId.isValid(flightId)) throw flightNotFound();
    const [flight] = await this.requireFlights()
      .aggregate<PublicFlightRow>(publicFlightByIdStages(new Types.ObjectId(flightId), now))
      .exec();
    if (!flight) throw flightNotFound();

    const taken = await this.takenSeats(flight._id, now);
    return {
      flightId: flight._id.toString(),
      cabins: [...flight.cabins]
        .sort((a, b) => CABIN_ORDER.indexOf(a.type) - CABIN_ORDER.indexOf(b.type))
        .map((cabin) => {
          const seats = cabinSeatLayout(cabin.type, cabin.totalSeats);
          const takenInCabin = taken.get(cabin._id.toString()) ?? new Set<string>();
          return {
            cabinId: cabin._id.toString(),
            type: cabin.type,
            seatLetters: [...SEAT_LETTERS[cabin.type]],
            rows: seats.length === 0 ? 0 : seats[seats.length - 1].row,
            seats: seats.map((seat) => ({ ...seat, available: !takenInCabin.has(seat.seatId) })),
          };
        }),
    };
  }

  /**
   * FLT-05 guard: lowering a cabin's seat count must not remove a seat that a passenger currently holds.
   * Throws 409 with a field-level error naming the affected seats.
   */
  async assertResizeKeepsHeldSeats(
    flightId: Types.ObjectId,
    cabin: { _id: Types.ObjectId; type: CabinType; totalSeats: number },
    newTotalSeats: number,
    now = this.clock.now(),
  ): Promise<void> {
    const removed = seatsRemovedByResize(cabin.type, cabin.totalSeats, newTotalSeats);
    if (removed.length === 0 || !this.assignments) return;
    const held = await this.assignments
      .aggregate<{ seatId: string }>([
        { $match: { flightId, cabinId: cabin._id, seatId: { $in: removed } } },
        ...activeSeatAssignmentStages(now),
        { $project: { _id: 0, seatId: 1 } },
      ])
      .exec();
    if (held.length === 0) return;
    const seats = held.map((entry) => entry.seatId).sort((a, b) => removed.indexOf(a) - removed.indexOf(b));
    const message = `totalSeats cannot remove seats already selected by passengers: ${seats.join(', ')}`;
    throw new ConflictException({ message: [message], errors: [{ field: 'totalSeats', messages: [message] }] });
  }

  /** Deletes every seat assignment of a flight, inside the caller's transaction (FLT-06 airline cancellation). */
  async releaseFlightSeats(flightId: Types.ObjectId, session: ClientSession): Promise<void> {
    await this.assignments?.deleteMany({ flightId }, { session });
  }

  /** cabinId -> seat IDs held by active bookings. */
  private async takenSeats(flightId: Types.ObjectId, now: Date): Promise<Map<string, Set<string>>> {
    if (!this.assignments) return new Map();
    const rows = await this.assignments
      .aggregate<{ cabinId: Types.ObjectId; seatId: string }>([
        { $match: { flightId } },
        ...activeSeatAssignmentStages(now),
        { $project: { _id: 0, cabinId: 1, seatId: 1 } },
      ])
      .exec();
    const taken = new Map<string, Set<string>>();
    for (const { cabinId, seatId } of rows) {
      const key = cabinId.toString();
      if (!taken.has(key)) taken.set(key, new Set());
      taken.get(key)!.add(seatId);
    }
    return taken;
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights) {
      throw new ServiceUnavailableException('Seat maps are unavailable because the database is not configured');
    }
    return this.flights;
  }
}

function flightNotFound(): NotFoundException {
  return new NotFoundException('Flight not found');
}
