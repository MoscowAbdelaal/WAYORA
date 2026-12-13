import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import { Airline } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { activeSeatBookingFilter } from '../flights/flight-availability.pipeline';
import { FLIGHT_CLOCK, systemFlightClock } from '../flights/flight-clock';
import type { FlightClock } from '../flights/flight-clock';
import { assertFlightAllows, bookableFlightFilter } from '../flights/flight-status';
import { Flight } from '../flights/schemas/flight.schema';
import { FlightSeatAssignment } from '../flights/schemas/flight-seat-assignment.schema';
import { seatOrdinal } from '../flights/seat-layout';
import { FlightBookingSegmentDirection, SelectSeatDto } from './dto/select-seat.dto';
import { SelectedSeatResponseDto } from './dto/selected-seat-response.dto';
import { FlightBookingStatus } from './flight-booking-status';
import { FlightBooking } from './schemas/flight-booking.schema';

/**
 * Seat selection for a passenger of the user's own booking (FLT-28, optional). Seat layouts, the seat-assignment
 * collection and the status-based release rule are owned by the Flights module (seat-layout.ts,
 * flight_seat_assignments, activeSeatBookingFilter); see docs/architecture/flight-seat-selection.md.
 *
 * Availability is decided at submission time, inside one transaction:
 * 1. a conditional write to the flight requires it to still be bookable and the seat to still be in the cabin's
 *    layout; it also touches updatedAt, so a concurrent FLT-05 resize or FLT-06 cancellation conflicts with it;
 * 2. an assignment of an inactive booking occupying the seat is removed (status-based release);
 * 3. the passenger's previous seat is removed and the new one inserted.
 * The unique (flightId, cabinId, seatId) index makes a seat taken concurrently a 409, and a failure at any step
 * rolls back the whole change, so a passenger never ends up with two seats or none.
 */
@Injectable()
export class FlightBookingSeatsService {
  constructor(
    @Optional() @InjectModel(FlightBooking.name) private readonly bookings?: Model<FlightBooking>,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @InjectModel(FlightSeatAssignment.name) private readonly assignments?: Model<FlightSeatAssignment>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  async selectSeat(actor: AuthenticatedUser, bookingId: string, input: SelectSeatDto): Promise<SelectedSeatResponseDto> {
    const bookings = this.require(this.bookings);
    const flights = this.require(this.flights);
    const assignments = this.require(this.assignments);
    const now = this.clock.now();

    if (!Types.ObjectId.isValid(bookingId)) throw new NotFoundException('Booking not found');
    const booking = await bookings.findById(bookingId).select('userId flightId cabinId returnFlightId returnCabinId passengers status holdExpiresAt');
    if (!booking) throw new NotFoundException('Booking not found');
    if (!booking.userId.equals(actor.id)) {
      throw new ForbiddenException('You can only select seats on your own bookings');
    }
    assertBookingAllowsSelection(booking, now);
    const passenger = booking.passengers.find((entry) => entry._id?.equals(input.passengerId));
    if (!passenger) throw fieldError(NotFoundException, 'passengerId', 'Passenger not found on this booking');

    const direction = input.direction ?? FlightBookingSegmentDirection.Outbound;
    const flightId = direction === FlightBookingSegmentDirection.Return ? booking.returnFlightId : booking.flightId;
    const cabinId = direction === FlightBookingSegmentDirection.Return ? booking.returnCabinId : booking.cabinId;
    if (!flightId || !cabinId) throw new NotFoundException('Booking segment not found');

    const flight = await flights.findById(flightId).select('airlineId status departureTime cabins');
    if (!flight) throw new NotFoundException('Flight not found');
    assertFlightAllows(flight, 'select seats', now);
    const airline = await this.require(this.airlines).findById(flight.airlineId).select('status');
    if (!airline || airline.status !== ProviderStatus.Active) {
      throw new ConflictException('Seats cannot be selected on flights from inactive airlines');
    }
    const cabin = flight.cabins.find((entry) => entry._id.equals(cabinId));
    if (!cabin) throw new NotFoundException('Cabin not found');
    const ordinal = seatOrdinal(cabin.type, input.seatId);
    if (ordinal === null || ordinal >= cabin.totalSeats) {
      throw fieldError(NotFoundException, 'seatId', `Seat ${input.seatId} does not exist in this booking's ${cabin.type} cabin`);
    }

    const result: SelectedSeatResponseDto = {
      bookingId: booking._id.toString(),
      direction,
      passengerId: passenger._id.toString(),
      flightId: flight._id.toString(),
      cabinId: cabin._id.toString(),
      seatId: input.seatId,
    };
    const seatKey = { flightId: flight._id, cabinId: cabin._id, seatId: input.seatId };

    const session = await assignments.db.startSession();
    try {
      await session.withTransaction(async () => {
        const touched = await flights.updateOne(
          { _id: flight._id, ...bookableFlightFilter(now), cabins: { $elemMatch: { _id: cabin._id, totalSeats: { $gt: ordinal } } } },
          { $currentDate: { updatedAt: true } },
          { session, timestamps: false },
        );
        if (touched.matchedCount === 0) {
          const current = await flights.findById(flight._id).select('status departureTime').session(session);
          if (current) assertFlightAllows(current, 'select seats', now);
          throw fieldError(ConflictException, 'seatId', `Seat ${input.seatId} no longer exists; the cabin's seat count changed`);
        }

        const occupant = await assignments.findOne(seatKey).session(session);
        if (occupant) {
          if (occupant.bookingId.equals(booking._id) && occupant.passengerId.equals(passenger._id)) return;
          const occupied = await bookings.exists({ _id: occupant.bookingId, ...activeSeatBookingFilter(now) }).session(session);
          if (occupied) throw seatUnavailable(input.seatId);
          await assignments.deleteOne({ _id: occupant._id }, { session });
        }
        await assignments.deleteOne({ bookingId: booking._id, passengerId: passenger._id, flightId: flight._id }, { session });
        await assignments.create([{ ...seatKey, bookingId: booking._id, passengerId: passenger._id, assignedAt: now }], { session });
      });
    } catch (error) {
      if (isDuplicateKey(error)) {
        if (error.keyPattern?.seatId) throw seatUnavailable(input.seatId);
        throw new ConflictException("This passenger's seat was changed at the same time; reload and try again");
      }
      throw error;
    } finally {
      await session.endSession();
    }
    return result;
  }

  private require<T>(model: Model<T> | undefined): Model<T> {
    if (!model) throw new ServiceUnavailableException('Seat selection is unavailable because the database is not configured');
    return model;
  }
}

function assertBookingAllowsSelection(
  booking: { status: FlightBookingStatus; holdExpiresAt: Date | null },
  now: Date,
): void {
  if (booking.status === FlightBookingStatus.Confirmed) return;
  if (booking.status === FlightBookingStatus.PendingPayment) {
    if (!booking.holdExpiresAt || booking.holdExpiresAt > now) return;
    throw new ConflictException('Seats cannot be selected because this booking\'s payment hold has expired');
  }
  throw new ConflictException(
    `Seats can only be selected for Pending Payment or Confirmed bookings; this booking is ${booking.status}`,
  );
}

function seatUnavailable(seatId: string): ConflictException {
  return fieldError(ConflictException, 'seatId', `Seat ${seatId} is no longer available`);
}

function fieldError<T extends HttpException>(
  Exception: new (body: object) => T,
  field: string,
  message: string,
): T {
  return new Exception({ message: [message], errors: [{ field, messages: [message] }] });
}

function isDuplicateKey(error: unknown): error is { code: number; keyPattern?: Record<string, unknown> } {
  return typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 11000;
}
