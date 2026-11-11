import { BadRequestException, Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airport } from '../../common/reference/airport.schema';
import { AirlineSchema } from '../airlines/schemas/airline.schema';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { AirportReferenceService } from './airport-reference.service';
import { localDateToUtcRange, localToday, utcToLocalTime } from './airport-time';
import { CabinType } from './cabin-type';
import { FlightSearchResponseDto, FlightSearchResultDto } from './dto/flight-search-response.dto';
import { SearchFlightsQueryDto } from './dto/search-flights-query.dto';
import { assertStoredCabinCurrency } from './flight-cabins.service';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { bookableFlightFilter } from './flight-status';
import { FieldError, validationFailed } from './flights.service';
import { Flight } from './schemas/flight.schema';
import { normalizeAirportCode } from './validators/is-airport-code.decorator';

const AIRLINES_COLLECTION: string = AirlineSchema.get('collection')!;
const FLIGHT_BOOKINGS_COLLECTION: string = FlightBookingSchema.get('collection')!;
const CABIN_ORDER = Object.values(CabinType);

interface SearchRow {
  _id: Types.ObjectId;
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: Date;
  arrivalTime: Date;
  airline: { _id: Types.ObjectId; name: string; code: string; logo?: { url?: string } };
  cabins: {
    _id: Types.ObjectId;
    type: CabinType;
    price: number;
    currency: string;
    freeBaggageAllowance: number;
    maxBaggageWeightKg: number;
    availableSeats: number;
  }[];
}

/**
 * Public one-way flight search (FLT-11). Read-only: results are not a reservation, and seats are only
 * taken by FlightInventoryService.reserveSeats() (FLT-22), which revalidates status and inventory atomically.
 */
@Injectable()
export class FlightSearchService {
  constructor(
    private readonly airports: AirportReferenceService,
    private readonly platformCurrency: PlatformCurrencyService,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  async search(query: SearchFlightsQueryDto, now = this.clock.now()): Promise<FlightSearchResponseDto> {
    const flights = this.requireFlights();
    const { departureAirport, arrivalAirport, day } = await this.resolveCriteria(query, now);
    const currency = await this.platformCurrency.getCurrency();

    const [result] = await flights
      .aggregate<{ items: SearchRow[]; count: { total: number }[] }>(
        searchPipeline({
          departureAirport: departureAirport.iata_code,
          arrivalAirport: arrivalAirport.iata_code,
          from: day.start,
          to: day.end,
          now,
          passengers: query.passengers,
          skip: (query.page - 1) * query.limit,
          limit: query.limit,
        }),
      )
      .exec();

    const total = result?.count[0]?.total ?? 0;
    return {
      items: (result?.items ?? []).map((row) =>
        toSearchResult(row, departureAirport.time_zone, arrivalAirport.time_zone, currency),
      ),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  /** Validates the route and the local date together so every invalid field is reported at once. */
  private async resolveCriteria(query: SearchFlightsQueryDto, now: Date) {
    const errors: FieldError[] = [];
    if (normalizeAirportCode(query.departureAirport) === normalizeAirportCode(query.arrivalAirport)) {
      errors.push({ field: 'arrivalAirport', messages: ['arrivalAirport must be different from departureAirport'] });
    }

    let airports: { departureAirport: Airport; arrivalAirport: Airport } | undefined;
    try {
      airports = await this.airports.requireAirports({
        departureAirport: query.departureAirport,
        arrivalAirport: query.arrivalAirport,
      });
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      errors.push(...((error.getResponse() as { errors?: FieldError[] }).errors ?? []));
    }

    let day: { start: Date; end: Date } | undefined;
    if (airports) {
      const { iata_code, time_zone } = airports.departureAirport;
      const range = localDateToUtcRange(query.departureDate, time_zone);
      if (!range.ok && range.error === 'invalid-zone') {
        throw new ServiceUnavailableException(`Airport ${iata_code} has no valid IANA time zone in the reference data`);
      }
      if (!range.ok) {
        errors.push({ field: 'departureDate', messages: ['departureDate is not a valid calendar date'] });
      } else if (query.departureDate < localToday(time_zone, now)) {
        errors.push({
          field: 'departureDate',
          messages: [`departureDate cannot be before today at ${iata_code} (${time_zone})`],
        });
      } else {
        day = range;
      }
    }

    if (errors.length > 0 || !airports || !day) throw validationFailed(errors);
    return { ...airports, day };
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights) {
      throw new ServiceUnavailableException('Flight search is unavailable because the database is not configured');
    }
    return this.flights;
  }
}

/**
 * One aggregation for all candidate flights: route + bookableFlightFilter(now) (FLT-30: Scheduled and not yet
 * departed, even if the departure job has not written Departed yet) + local-day UTC range (served by
 * the departureAirport/arrivalAirport/status/departureTime index), active airline, and per-cabin availability.
 *
 * Availability uses the authoritative FLT-22 cabin counters (totalSeats - bookedSeats - heldSeats, as in
 * reserveSeats()). Holds whose 10-minute window has passed but which FLT-22 has not yet released are still in
 * heldSeats, so their seats (Pending Payment bookings with holdExpiresAt <= now) are discounted; once FLT-22
 * releases expired holds this correction is zero.
 */
function searchPipeline(input: {
  departureAirport: string;
  arrivalAirport: string;
  from: Date;
  to: Date;
  now: Date;
  passengers: number;
  skip: number;
  limit: number;
}): PipelineStage[] {
  const expiredSeatsInCabin = {
    $sum: {
      $map: {
        input: { $filter: { input: '$expiredHolds', as: 'hold', cond: { $eq: ['$$hold._id', '$$cabin._id'] } } },
        as: 'hold',
        in: '$$hold.seats',
      },
    },
  };
  const activeHeldSeats = { $max: [0, { $subtract: [{ $ifNull: ['$$cabin.heldSeats', 0] }, expiredSeatsInCabin] }] };

  return [
    {
      $match: {
        $and: [
          bookableFlightFilter(input.now),
          {
            departureAirport: input.departureAirport,
            arrivalAirport: input.arrivalAirport,
            departureTime: { $gte: input.from, $lt: input.to },
          },
        ],
      },
    },
    {
      $lookup: {
        from: AIRLINES_COLLECTION,
        localField: 'airlineId',
        foreignField: '_id',
        // Airlines without a status are legacy records and count as Active (ACC-15).
        pipeline: [{ $match: { status: { $ne: ProviderStatus.Deactivated } } }, { $project: { name: 1, code: 1, 'logo.url': 1 } }],
        as: 'airline',
      },
    },
    { $unwind: '$airline' },
    {
      $lookup: {
        from: FLIGHT_BOOKINGS_COLLECTION,
        localField: '_id',
        foreignField: 'flightId',
        pipeline: [
          { $match: { status: FlightBookingStatus.PendingPayment, holdExpiresAt: { $lte: input.now } } },
          { $group: { _id: '$cabinId', seats: { $sum: '$seats' } } },
        ],
        as: 'expiredHolds',
      },
    },
    {
      $project: {
        flightNumber: 1,
        departureAirport: 1,
        arrivalAirport: 1,
        departureTime: 1,
        arrivalTime: 1,
        airline: 1,
        cabins: {
          $filter: {
            input: {
              $map: {
                input: '$cabins',
                as: 'cabin',
                in: {
                  _id: '$$cabin._id',
                  type: '$$cabin.type',
                  price: '$$cabin.price',
                  currency: '$$cabin.currency',
                  freeBaggageAllowance: '$$cabin.freeBaggageAllowance',
                  maxBaggageWeightKg: '$$cabin.maxBaggageWeightKg',
                  availableSeats: {
                    $subtract: [
                      '$$cabin.totalSeats',
                      { $add: [{ $ifNull: ['$$cabin.bookedSeats', 0] }, activeHeldSeats] },
                    ],
                  },
                },
              },
            },
            as: 'cabin',
            cond: { $gte: ['$$cabin.availableSeats', input.passengers] },
          },
        },
      },
    },
    { $match: { 'cabins.0': { $exists: true } } },
    {
      $facet: {
        items: [{ $sort: { departureTime: 1, _id: 1 } }, { $skip: input.skip }, { $limit: input.limit }],
        count: [{ $count: 'total' }],
      },
    },
  ];
}

/** Explicit field mapping: only aggregate availability leaves the service, never booking records. */
function toSearchResult(row: SearchRow, departureZone: string, arrivalZone: string, currency: string): FlightSearchResultDto {
  return {
    flightId: row._id.toString(),
    flightNumber: row.flightNumber,
    airline: {
      id: row.airline._id.toString(),
      name: row.airline.name,
      code: row.airline.code,
      logoUrl: row.airline.logo?.url ?? '',
    },
    departureAirport: row.departureAirport,
    arrivalAirport: row.arrivalAirport,
    departureTime: row.departureTime.toISOString(),
    arrivalTime: row.arrivalTime.toISOString(),
    departureLocalTime: utcToLocalTime(row.departureTime, departureZone),
    arrivalLocalTime: utcToLocalTime(row.arrivalTime, arrivalZone),
    cabins: [...row.cabins]
      .sort((a, b) => CABIN_ORDER.indexOf(a.type) - CABIN_ORDER.indexOf(b.type))
      .map((cabin) => {
        assertStoredCabinCurrency(cabin, currency);
        return {
          cabinId: cabin._id.toString(),
          type: cabin.type,
          price: cabin.price,
          currency,
          availableSeats: cabin.availableSeats,
          freeBaggageAllowance: cabin.freeBaggageAllowance,
          maxBaggageWeightKg: cabin.maxBaggageWeightKg,
        };
      }),
  };
}
