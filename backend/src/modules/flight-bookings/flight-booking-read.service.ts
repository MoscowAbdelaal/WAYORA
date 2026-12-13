import {
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { generateBookingReference } from './booking-reference';
import { Airline } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { UserRole } from '../auth/schemas/user.schema';
import { RefundService } from '../payments/refund.service';
import { RefundBookingType } from '../payments/refund-status';
import { FLIGHT_CLOCK, systemFlightClock } from '../flights/flight-clock';
import type { FlightClock } from '../flights/flight-clock';
import { Flight } from '../flights/schemas/flight.schema';
import { FlightSeatAssignment } from '../flights/schemas/flight-seat-assignment.schema';
import { TripType } from '../flights/round-trip';
import { FlightBookingStatus } from './flight-booking-status';
import type {
  FlightBookingGroupsResponseDto,
  FlightBookingReadResponseDto,
  FlightBookingSegmentReadDto,
} from './dto/flight-booking-read-response.dto';
import { FlightBooking } from './schemas/flight-booking.schema';

type StoredBooking = FlightBooking & { _id: Types.ObjectId; createdAt: Date };
type StoredFlight = Flight & { _id: Types.ObjectId };

@Injectable()
export class FlightBookingReadService {
  constructor(
    @Optional()
    @InjectModel(FlightBooking.name)
    private readonly bookings?: Model<FlightBooking>,
    @Optional()
    @InjectModel(Flight.name)
    private readonly flights?: Model<Flight>,
    @Optional()
    @InjectModel(Airline.name)
    private readonly airlines?: Model<Airline>,
    @Optional()
    @Inject(FLIGHT_CLOCK)
    private readonly clock: FlightClock = systemFlightClock,
    @Optional() private readonly refunds?: RefundService,
    @Optional() @InjectModel(FlightSeatAssignment.name) private readonly seatAssignments?: Model<FlightSeatAssignment>,
  ) {}

  async hasUpcomingConfirmedBooking(userId: string, asOf: Date): Promise<boolean> {
    const bookings = await this.requireBookings()
      .find({
        userId: new Types.ObjectId(userId),
        status: FlightBookingStatus.Confirmed,
      })
      .select('flightId returnFlightId')
      .lean<Array<Pick<StoredBooking, 'flightId' | 'returnFlightId'>>>()
      .exec();
    const flightIds = [...new Set(bookings.flatMap(({ flightId, returnFlightId }) => [
      flightId.toString(),
      ...(returnFlightId ? [returnFlightId.toString()] : []),
    ]))].map((id) => new Types.ObjectId(id));
    if (flightIds.length === 0) return false;

    return Boolean(await this.requireFlights()
      .exists({ _id: { $in: flightIds }, arrivalTime: { $gt: asOf } })
      .exec());
  }

  async listOwnBookings(
    actor: AuthenticatedUser,
  ): Promise<FlightBookingGroupsResponseDto> {
    const records = await this.requireBookings()
      .find({ userId: new Types.ObjectId(actor.id) })
      .sort({ createdAt: -1, _id: -1 })
      .lean<StoredBooking[]>()
      .exec();
    await this.ensureReferences(records);
    const responses = await this.mapBookings(records);
    const asOf = this.clock.now().getTime();
    const groups: FlightBookingGroupsResponseDto = {
      upcoming: [],
      past: [],
      cancelled: [],
    };

    for (const [index, booking] of records.entries()) {
      const response = responses[index];
      const lastArrival = Math.max(
        ...response.segments.map((segment) =>
          Date.parse(segment.flight.arrivalTime),
        ),
      );
      if (
        booking.status === FlightBookingStatus.Cancelled ||
        booking.status === FlightBookingStatus.Expired
      ) {
        groups.cancelled.push(response);
      } else if (
        booking.status === FlightBookingStatus.Completed ||
        lastArrival <= asOf
      ) {
        groups.past.push(response);
      } else {
        groups.upcoming.push(response);
      }
    }

    groups.upcoming.sort(
      (left, right) => firstDeparture(left) - firstDeparture(right),
    );
    groups.past.sort((left, right) => lastArrival(right) - lastArrival(left));
    groups.cancelled.sort(
      (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt),
    );
    return groups;
  }

  async getBooking(
    actor: AuthenticatedUser,
    bookingId: string,
  ): Promise<FlightBookingReadResponseDto> {
    if (!Types.ObjectId.isValid(bookingId))
      throw new NotFoundException('Booking not found');
    const isAdministrator = actor.role === UserRole.Administrator;
    const filter = isAdministrator
      ? { _id: new Types.ObjectId(bookingId) }
      : {
          _id: new Types.ObjectId(bookingId),
          userId: new Types.ObjectId(actor.id),
        };
    const booking = await this.requireBookings()
      .findOne(filter)
      .lean<StoredBooking>()
      .exec();
    // A non-owner receives the same 404 as a missing ID, so booking existence is not disclosed.
    if (!booking) throw new NotFoundException('Booking not found');
    await this.ensureReferences([booking]);
    const [response] = await this.mapBookings([booking]);
    const refund = await this.refunds?.findForBooking(booking._id, RefundBookingType.Flight);
    return refund ? { ...response, refund } : response;
  }

  /** Backfills the FLT-23 reference once for pre-FLT-25 records without changing their booking state. */
  private async ensureReferences(records: StoredBooking[]): Promise<void> {
    const model = this.requireBookings();
    for (const booking of records) {
      if (booking.bookingReference) continue;
      let saved = false;
      for (let attempt = 0; attempt < 3 && !saved; attempt += 1) {
        const reference = generateBookingReference();
        try {
          const update = await model
            .updateOne(
              {
                _id: booking._id,
                $or: [
                  { bookingReference: { $exists: false } },
                  { bookingReference: null },
                ],
              },
              { $set: { bookingReference: reference } },
              { timestamps: false },
            )
            .exec();
          if (update.modifiedCount === 1) {
            booking.bookingReference = reference;
            saved = true;
          } else {
            const current = await model
              .findById(booking._id)
              .select('bookingReference')
              .lean()
              .exec();
            if (current?.bookingReference) {
              booking.bookingReference = current.bookingReference;
              saved = true;
            }
          }
        } catch (error) {
          if ((error as { code?: number }).code !== 11000 || attempt === 2)
            throw error;
        }
      }
      if (!saved)
        throw new ServiceUnavailableException(
          'A booking reference could not be assigned',
        );
    }
  }

  private async mapBookings(
    bookings: StoredBooking[],
  ): Promise<FlightBookingReadResponseDto[]> {
    if (bookings.length === 0) return [];
    if (
      bookings.some(
        (booking) =>
          (booking.tripType === TripType.RoundTrip &&
            (!booking.returnFlightId || !booking.returnCabinId)) ||
          Boolean(booking.returnFlightId) !== Boolean(booking.returnCabinId),
      )
    ) {
      throw new ServiceUnavailableException('A booking segment is unavailable');
    }
    const flightIds = [
      ...new Set(
        bookings.flatMap((booking) => [
          booking.flightId.toString(),
          ...(booking.returnFlightId
            ? [booking.returnFlightId.toString()]
            : []),
        ]),
      ),
    ].map((id) => new Types.ObjectId(id));
    const flights = await this.requireFlights()
      .find({ _id: { $in: flightIds } })
      .select(
        'flightNumber airlineId departureAirport arrivalAirport departureTime arrivalTime cabins',
      )
      .lean<StoredFlight[]>()
      .exec();
    const flightById = new Map(
      flights.map((flight) => [flight._id.toString(), flight]),
    );
    const airlineIds = [
      ...new Set(flights.map((flight) => flight.airlineId.toString())),
    ].map((id) => new Types.ObjectId(id));
    const airlines = airlineIds.length
      ? await this.requireAirlines()
          .find({ _id: { $in: airlineIds } })
          .select('name code')
          .lean()
          .exec()
      : [];
    const airlineById = new Map(
      airlines.map((airline) => [airline._id.toString(), airline]),
    );
    const assignments = this.seatAssignments
      ? await this.seatAssignments
          .find({ bookingId: { $in: bookings.map((booking) => booking._id) } })
          .select('bookingId passengerId flightId cabinId seatId')
          .lean<Array<Pick<FlightSeatAssignment, 'bookingId' | 'passengerId' | 'flightId' | 'cabinId' | 'seatId'>>>()
          .exec()
      : [];
    const bookingById = new Map(bookings.map((booking) => [booking._id.toString(), booking]));
    const passengerSeats = new Map<string, Array<{ direction: 'outbound' | 'return'; seatId: string }>>();
    for (const assignment of assignments) {
      const booking = bookingById.get(assignment.bookingId.toString());
      if (!booking) continue;
      const direction = assignment.flightId.equals(booking.flightId) && assignment.cabinId.equals(booking.cabinId)
        ? 'outbound'
        : booking.returnFlightId?.equals(assignment.flightId) && booking.returnCabinId?.equals(assignment.cabinId)
          ? 'return'
          : undefined;
      if (!direction) continue;
      const key = `${booking._id.toString()}:${assignment.passengerId.toString()}`;
      passengerSeats.set(key, [...(passengerSeats.get(key) ?? []), { direction, seatId: assignment.seatId }]);
    }

    return bookings.map((booking) => {
      const segments: FlightBookingSegmentReadDto[] = [
        this.mapSegment(
          booking.flightId,
          booking.cabinId,
          'outbound',
          flightById,
          airlineById,
        ),
      ];
      if (booking.returnFlightId && booking.returnCabinId) {
        segments.push(
          this.mapSegment(
            booking.returnFlightId,
            booking.returnCabinId,
            'return',
            flightById,
            airlineById,
          ),
        );
      }
      return {
        id: booking._id.toString(),
        bookingReference: booking.bookingReference!,
        tripType: booking.tripType ?? TripType.OneWay,
        status: booking.status,
        segments,
        seats: booking.seats,
        passengers: (booking.passengers ?? []).map((passenger) => {
          const seats = passengerSeats.get(`${booking._id.toString()}:${passenger._id.toString()}`) ?? [];
          return {
            id: passenger._id.toString(),
            firstName: passenger.firstName,
            lastName: passenger.lastName,
            email: passenger.email,
            extraBags: passenger.extraBags,
            extraBagWeightsKg: passenger.extraBagWeightsKg ?? [],
            ...(seats.length ? { seats } : {}),
          };
        }),
        totalAmount: booking.totalAmount,
        createdAt: booking.createdAt.toISOString(),
        holdExpiresAt: booking.holdExpiresAt?.toISOString() ?? null,
      };
    });
  }

  private mapSegment(
    flightId: Types.ObjectId,
    cabinId: Types.ObjectId,
    direction: 'outbound' | 'return',
    flights: Map<string, StoredFlight>,
    airlines: Map<string, { name: string; code: string }>,
  ): FlightBookingSegmentReadDto {
    const flight = flights.get(flightId.toString());
    if (!flight)
      throw new ServiceUnavailableException(
        'Flight data for a booking is unavailable',
      );
    const airline = airlines.get(flight.airlineId.toString());
    if (!airline)
      throw new ServiceUnavailableException(
        'Airline data for a booking is unavailable',
      );
    const cabin = flight.cabins.find((entry) => entry._id.equals(cabinId));
    if (!cabin)
      throw new ServiceUnavailableException(
        'Cabin data for a booking is unavailable',
      );
    return {
      direction,
      flight: {
        id: flight._id.toString(),
        flightNumber: flight.flightNumber,
        airline: { name: airline.name, code: airline.code },
        departureAirport: flight.departureAirport,
        arrivalAirport: flight.arrivalAirport,
        departureTime: flight.departureTime.toISOString(),
        arrivalTime: flight.arrivalTime.toISOString(),
      },
      cabin: { id: cabin._id.toString(), type: cabin.type },
    };
  }

  private requireBookings(): Model<FlightBooking> {
    if (!this.bookings)
      throw new ServiceUnavailableException(
        'Flight bookings are unavailable because the database is not configured',
      );
    return this.bookings;
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights)
      throw new ServiceUnavailableException(
        'Flight data is unavailable because the database is not configured',
      );
    return this.flights;
  }

  private requireAirlines(): Model<Airline> {
    if (!this.airlines)
      throw new ServiceUnavailableException(
        'Airline data is unavailable because the database is not configured',
      );
    return this.airlines;
  }
}

function firstDeparture(booking: FlightBookingReadResponseDto): number {
  return Math.min(
    ...booking.segments.map((segment) =>
      Date.parse(segment.flight.departureTime),
    ),
  );
}

function lastArrival(booking: FlightBookingReadResponseDto): number {
  return Math.max(
    ...booking.segments.map((segment) =>
      Date.parse(segment.flight.arrivalTime),
    ),
  );
}
