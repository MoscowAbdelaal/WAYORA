import { BadRequestException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { AirportReferenceService } from './airport-reference.service';
import { FlightSchedule, requireFlightSchedule } from './airport-time';
import { CabinType } from './cabin-type';
import {
  FlightBookingsResponseDto,
  ManifestBookingDto,
  ManifestCabinDto,
} from './dto/flight-bookings-response.dto';
import {
  ListFlightBookingsQueryDto,
  MANIFEST_EXPORT_STATUSES,
  MANIFEST_LIST_STATUSES,
} from './dto/list-flight-bookings-query.dto';
import { cabinActiveHeldSeats, cabinSeatsRemaining, expiredHoldsStage } from './flight-availability.pipeline';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { effectiveFlightStatus } from './flight-status';
import { FlightsService } from './flights.service';
import { toCsv } from './passenger-csv';
import { TripType } from './round-trip';
import { Flight } from './schemas/flight.schema';
import { FlightSeatAssignment } from './schemas/flight-seat-assignment.schema';

const CABIN_ORDER = Object.values(CabinType);

/** CSV columns of the passenger export (FLT-29), in order. */
export const PASSENGER_EXPORT_COLUMNS = [
  'Booking reference',
  'Last name',
  'First name',
  'Cabin',
  'Seat',
  'Booking status',
  'Segment',
] as const;

interface ManifestFlight {
  _id: Types.ObjectId;
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: Date;
  arrivalTime: Date;
  departureLocalDate: string;
  status: Flight['status'];
  cabins: (Omit<ManifestCabinDto, 'cabinId'> & { _id: Types.ObjectId })[];
}

interface BookingRow {
  _id: Types.ObjectId;
  bookingReference?: string | null;
  status: FlightBookingStatus;
  tripType?: ManifestBookingDto['tripType'];
  segment: 'Outbound' | 'Return';
  cabinId: Types.ObjectId;
  seats: number;
  passengers: { _id?: Types.ObjectId; firstName: string; lastName: string }[];
  createdAt?: Date;
  cancelledAt?: Date | null;
}

export interface PassengerExport {
  fileName: string;
  csv: string;
}

/**
 * Airline moderator booking list and passenger export for one flight (FLT-29). Read-only.
 *
 * Authorization: the moderator's airline comes from their persisted assignment (FlightsService.resolveOwnAirline;
 * unassigned or deactivated airlines get 403). The flight is then loaded with a query scoped to that airline, so
 * another airline's flight is indistinguishable from a missing one (404), like the ResourceAccessPolicy booking
 * checks. Bookings are read only for that verified flight. No bookable-flight filter: Cancelled and Departed
 * flights stay viewable.
 */
@Injectable()
export class FlightManifestService {
  constructor(
    private readonly flightsService: FlightsService,
    private readonly airports: AirportReferenceService,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @InjectModel(FlightBooking.name) private readonly bookings?: Model<FlightBooking>,
    @Optional() @InjectModel(FlightSeatAssignment.name) private readonly assignments?: Model<FlightSeatAssignment>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  async listBookings(actor: AuthenticatedUser, flightId: string, query: ListFlightBookingsQueryDto): Promise<FlightBookingsResponseDto> {
    const now = this.clock.now();
    const flight = await this.findOwnFlight(actor, flightId, 'view bookings', now);
    const schedule = await this.flightSchedule(flight);
    const statuses = query.status ? [query.status] : [...MANIFEST_LIST_STATUSES];
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const [result] = await this.require(this.bookings)
      .aggregate<{ items: BookingRow[]; total: { count: number }[] }>([
        ...bookingsOnFlight(flight._id, statuses),
        { $sort: { createdAt: 1, _id: 1 } },
        { $facet: { items: [{ $skip: (page - 1) * limit }, { $limit: limit }], total: [{ $count: 'count' }] } },
      ])
      .exec();
    const rows = result?.items ?? [];
    const total = result?.total[0]?.count ?? 0;
    const seats = await this.selectedSeats(flight._id, rows);
    const cabinTypes = new Map(flight.cabins.map((cabin) => [cabin._id.toString(), cabin.type]));

    return {
      flight: {
        flightId: flight._id.toString(),
        flightNumber: flight.flightNumber,
        departureAirport: flight.departureAirport,
        arrivalAirport: flight.arrivalAirport,
        departureTime: flight.departureTime.toISOString(),
        departureLocalDate: flight.departureLocalDate,
        schedule,
        status: effectiveFlightStatus(flight, now),
      },
      cabins: [...flight.cabins]
        .sort((a, b) => CABIN_ORDER.indexOf(a.type) - CABIN_ORDER.indexOf(b.type))
        .map((cabin) => ({
          cabinId: cabin._id.toString(),
          type: cabin.type,
          totalSeats: cabin.totalSeats,
          bookedSeats: cabin.bookedSeats,
          heldSeats: cabin.heldSeats,
          seatsRemaining: cabin.seatsRemaining,
        })),
      items: rows.map((row) => ({
        bookingId: row._id.toString(),
        bookingReference: row.bookingReference ?? null,
        status: row.status,
        tripType: row.tripType ?? TripType.OneWay,
        segment: row.segment,
        cabin: { cabinId: row.cabinId.toString(), type: cabinTypes.get(row.cabinId.toString())! },
        seats: row.seats,
        passengers: row.passengers.map((passenger) => ({
          passengerId: passenger._id?.toString() ?? '',
          firstName: passenger.firstName,
          lastName: passenger.lastName,
          seatId: seatOf(seats, row, passenger._id),
        })),
        createdAt: (row.createdAt ?? row._id.getTimestamp()).toISOString(),
        cancelledAt: row.cancelledAt?.toISOString() ?? null,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      filters: { status: query.status ?? null },
    };
  }

  /** Every travelling passenger (Confirmed and Completed bookings) of the flight as CSV, sorted by name. */
  async exportPassengers(actor: AuthenticatedUser, flightId: string): Promise<PassengerExport> {
    const now = this.clock.now();
    const flight = await this.findOwnFlight(actor, flightId, 'export passengers', now);
    const rows = await this.require(this.bookings)
      .aggregate<BookingRow>([...bookingsOnFlight(flight._id, [...MANIFEST_EXPORT_STATUSES]), { $sort: { createdAt: 1, _id: 1 } }])
      .exec();
    const seats = await this.selectedSeats(flight._id, rows);
    const cabinTypes = new Map(flight.cabins.map((cabin) => [cabin._id.toString(), cabin.type]));
    const collator = new Intl.Collator('en', { sensitivity: 'base' });

    const records = rows
      .flatMap((row) =>
        row.passengers.map((passenger) => ({
          reference: row.bookingReference ?? '',
          lastName: passenger.lastName,
          firstName: passenger.firstName,
          cabin: cabinTypes.get(row.cabinId.toString()) ?? '',
          seat: seatOf(seats, row, passenger._id) ?? '',
          status: row.status,
          segment: row.segment,
        })),
      )
      .sort(
        (a, b) =>
          collator.compare(a.lastName, b.lastName) ||
          collator.compare(a.firstName, b.firstName) ||
          a.reference.localeCompare(b.reference),
      );

    return {
      fileName: `passengers-${flight.flightNumber}-${flight.departureLocalDate}.csv`,
      csv: toCsv(
        PASSENGER_EXPORT_COLUMNS,
        records.map((record) => [record.reference, record.lastName, record.firstName, record.cabin, record.seat, record.status, record.segment]),
      ),
    };
  }

  /**
   * GEN-06 `schedule` (airport-local times) for the flight. This is a single-flight response, so a missing airport
   * record or an invalid IANA zone is a 503, never a guessed local time.
   */
  private async flightSchedule(flight: ManifestFlight): Promise<FlightSchedule> {
    let zones: { departureAirport: { time_zone: string }; arrivalAirport: { time_zone: string } };
    try {
      zones = await this.airports.requireAirports({
        departureAirport: flight.departureAirport,
        arrivalAirport: flight.arrivalAirport,
      });
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw new ServiceUnavailableException("The flight's airports are missing from the airport reference data");
      }
      throw error;
    }
    return requireFlightSchedule(flight, zones.departureAirport.time_zone, zones.arrivalAirport.time_zone);
  }

  /** The moderator's own flight with FLT-22 seat counts per cabin; 404 for missing, malformed or other airlines' IDs. */
  private async findOwnFlight(actor: AuthenticatedUser, flightId: string, action: string, now: Date): Promise<ManifestFlight> {
    const flights = this.require(this.flights);
    const airline = await this.flightsService.resolveOwnAirline(actor.id, action);
    if (!Types.ObjectId.isValid(flightId)) throw flightNotFound();
    const [flight] = await flights
      .aggregate<ManifestFlight>([
        { $match: { _id: new Types.ObjectId(flightId), airlineId: airline._id } },
        expiredHoldsStage(now),
        {
          $project: {
            flightNumber: 1,
            departureAirport: 1,
            arrivalAirport: 1,
            departureTime: 1,
            arrivalTime: 1,
            departureLocalDate: 1,
            status: 1,
            cabins: {
              $map: {
                input: '$cabins',
                as: 'cabin',
                in: {
                  _id: '$$cabin._id',
                  type: '$$cabin.type',
                  totalSeats: '$$cabin.totalSeats',
                  bookedSeats: { $ifNull: ['$$cabin.bookedSeats', 0] },
                  heldSeats: cabinActiveHeldSeats(),
                  seatsRemaining: cabinSeatsRemaining(),
                },
              },
            },
          },
        },
      ])
      .exec();
    if (!flight) throw flightNotFound();
    return flight;
  }

  /** bookingId -> passengerId -> seatId for the given bookings on this flight, in one query (FLT-28). */
  private async selectedSeats(flightId: Types.ObjectId, rows: BookingRow[]): Promise<Map<string, string>> {
    const ids = rows.filter((row) => row.segment === 'Outbound' && row.status !== FlightBookingStatus.Cancelled).map((row) => row._id);
    if (ids.length === 0 || !this.assignments) return new Map();
    const assigned = await this.assignments
      .find({ flightId, bookingId: { $in: ids } })
      .select('bookingId passengerId seatId')
      .lean()
      .exec();
    return new Map(assigned.map((entry) => [`${entry.bookingId.toString()}:${entry.passengerId.toString()}`, entry.seatId]));
  }

  private require<T>(model: Model<T> | undefined): Model<T> {
    if (!model) throw new ServiceUnavailableException('Flight bookings are unavailable because the database is not configured');
    return model;
  }
}

/**
 * Bookings of `flightId` in `statuses`, on either segment, projected to manifest fields only (no email, user,
 * payment or amount data). For a round trip whose return segment is this flight, the return cabin is used.
 */
function bookingsOnFlight(flightId: Types.ObjectId, statuses: FlightBookingStatus[]) {
  return [
    { $match: { status: { $in: statuses }, $or: [{ flightId }, { returnFlightId: flightId }] } },
    {
      $project: {
        bookingReference: 1,
        status: 1,
        tripType: 1,
        segment: { $cond: [{ $eq: ['$flightId', flightId] }, 'Outbound', 'Return'] },
        cabinId: { $cond: [{ $eq: ['$flightId', flightId] }, '$cabinId', '$returnCabinId'] },
        seats: 1,
        'passengers._id': 1,
        'passengers.firstName': 1,
        'passengers.lastName': 1,
        createdAt: 1,
        cancelledAt: 1,
      },
    },
  ];
}

/** Selected seat of a passenger; seats are selected on the outbound flight only, and Cancelled bookings hold none. */
function seatOf(seats: Map<string, string>, row: BookingRow, passengerId: Types.ObjectId | undefined): string | null {
  if (!passengerId) return null;
  return seats.get(`${row._id.toString()}:${passengerId.toString()}`) ?? null;
}

function flightNotFound(): NotFoundException {
  return new NotFoundException('Flight not found');
}
