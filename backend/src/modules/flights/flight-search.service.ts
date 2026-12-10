import { BadRequestException, Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { Airport } from '../../common/reference/airport.schema';
import { AirportReferenceService } from './airport-reference.service';
import { FLIGHT_DURATION_MS, assertAirportZones, localDateToUtcRange, localToday, toFlightSchedule, utcToLocalTime } from './airport-time';
import { PublicFlightRow, publicFlightStages } from './flight-availability.pipeline';
import { CabinType } from './cabin-type';
import {
  FlightSearchResponseDto,
  FlightSearchResultDto,
  OneWaySearchResponseDto,
  RoundTripSearchResponseDto,
  SearchFiltersDto,
} from './dto/flight-search-response.dto';
import { FlightSortField, SearchFlightsQueryDto, SortOrder } from './dto/search-flights-query.dto';
import { assertStoredCabinCurrency } from './flight-cabins.service';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { bookableFlightFilter } from './flight-status';
import { FieldError, validationFailed } from './flights.service';
import { ROUND_TRIP_COMPATIBILITY_DESCRIPTION, ROUND_TRIP_COMPATIBILITY_RULE, TripType } from './round-trip';
import { Flight } from './schemas/flight.schema';
import { normalizeAirportCode } from './validators/is-airport-code.decorator';

const CABIN_ORDER = Object.values(CabinType);

type SearchRow = PublicFlightRow;

type LocalDay = { start: Date; end: Date };

interface SegmentQuery {
  from: Airport;
  to: Airport;
  day: LocalDay;
  now: Date;
  passengers: number;
  page: number;
  limit: number;
  departureAfter?: Date;
  arrivalBefore?: Date;
  withBounds?: boolean;
  refinements: Refinements;
}

/** FLT-15 price filter and sort, and the FLT-12(c) cabin-class filter, for one segment. */
interface Refinements {
  cabinType?: CabinType;
  minPrice?: number;
  maxPrice?: number;
  sort?: FlightSortField;
  order: SortOrder;
}

interface SegmentBounds {
  minArrival: Date;
  maxArrival: Date;
  minDeparture: Date;
  maxDeparture: Date;
}

interface SegmentResult {
  items: SearchRow[];
  total: number;
  bounds?: SegmentBounds;
}

const EMPTY_SEGMENT: SegmentResult = { items: [], total: 0 };
const ROUND_TRIP_ONLY_FIELDS = ['returnDate', 'returnPage', 'returnLimit'] as const;

/** Shared by direct search and adapters that may return before querying inventory. */
export function oneWayReturnParameterErrors(query: Partial<SearchFlightsQueryDto>): FieldError[] {
  return ROUND_TRIP_ONLY_FIELDS.filter((field) => query[field] !== undefined).map((field) => ({
    field,
    messages: [`${field} is only allowed when tripType is round-trip`],
  }));
}

/**
 * Public flight search: one-way (FLT-11) and round-trip (FLT-12). Read-only: results are not a reservation, and seats are only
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

  /** Dispatches on tripType: the FLT-11 page for one-way, the FLT-12 response for round-trip. */
  async find(query: SearchFlightsQueryDto, now = this.clock.now()): Promise<OneWaySearchResponseDto | RoundTripSearchResponseDto> {
    return query.tripType === TripType.RoundTrip ? this.searchRoundTrip(query, now) : this.search(query, now);
  }

  /** One-way search (FLT-11). Round-trip-only parameters are rejected. */
  async search(query: SearchFlightsQueryDto, now = this.clock.now()): Promise<OneWaySearchResponseDto> {
    const flights = this.requireFlights();
    const errors = oneWayReturnParameterErrors(query);
    errors.push(...refinementErrors(query));
    const route = await this.resolveRoute(query, errors);
    const day = route && this.resolveDay(query.departureDate, 'departureDate', route.departureAirport, now, errors);
    if (errors.length > 0 || !route || !day) throw validationFailed(errors);
    const currency = await this.platformCurrency.getCurrency();

    const result = await this.runSegment(flights, {
      from: route.departureAirport,
      to: route.arrivalAirport,
      day,
      now,
      passengers: query.passengers,
      page: query.page,
      limit: query.limit,
      refinements: toRefinements(query),
    });
    return {
      ...toPage(result, route.departureAirport, route.arrivalAirport, currency, query.page, query.limit),
      criteria: {
        departureAirport: route.departureAirport.iata_code,
        arrivalAirport: route.arrivalAirport.iata_code,
        departureDate: query.departureDate,
        passengers: query.passengers,
      },
      filters: toAppliedFilters(query),
    };
  }

  /**
   * Round-trip search (FLT-12): the FLT-11 segment search for origin -> destination on departureDate and for
   * destination -> origin on returnDate (each in its departure airport's time zone), run in parallel. Only
   * options with a compatible partner (isRoundTripCompatible) are kept, so if either segment has none, both are
   * empty. Each segment is paginated separately (page/limit and returnPage/returnLimit).
   */
  async searchRoundTrip(query: SearchFlightsQueryDto, now = this.clock.now()): Promise<RoundTripSearchResponseDto> {
    const flights = this.requireFlights();
    const errors: FieldError[] = [];
    if (query.returnDate === undefined) {
      errors.push({ field: 'returnDate', messages: ['returnDate is required when tripType is round-trip'] });
    } else if (query.returnDate < query.departureDate) {
      errors.push({ field: 'returnDate', messages: ['returnDate cannot be earlier than departureDate'] });
    }
    errors.push(...refinementErrors(query));
    const route = await this.resolveRoute(query, errors);
    let outboundDay: LocalDay | undefined;
    let returnDay: LocalDay | undefined;
    if (route) {
      outboundDay = this.resolveDay(query.departureDate, 'departureDate', route.departureAirport, now, errors);
      if (query.returnDate !== undefined && query.returnDate >= query.departureDate) {
        // The return segment departs from the destination, so its date is local there.
        returnDay = this.resolveDay(query.returnDate, 'returnDate', route.arrivalAirport, now, errors);
      }
    }
    if (errors.length > 0 || !route || !outboundDay || !returnDay) throw validationFailed(errors);
    const currency = await this.platformCurrency.getCurrency();

    const returnPage = query.returnPage ?? 1;
    const returnLimit = query.returnLimit ?? 10;
    // FLT-15: the same price filter and sort apply to each segment independently; pairing below is then judged
    // on the filtered segments, so only combinable options that pass the filter remain.
    const refinements = toRefinements(query);
    const outboundSegment: SegmentQuery = {
      from: route.departureAirport, to: route.arrivalAirport, day: outboundDay, now,
      passengers: query.passengers, page: query.page, limit: query.limit, refinements,
    };
    const returnSegment: SegmentQuery = {
      from: route.arrivalAirport, to: route.departureAirport, day: returnDay, now,
      passengers: query.passengers, page: returnPage, limit: returnLimit, refinements,
    };

    let [outbound, inbound] = await Promise.all([
      this.runSegment(flights, { ...outboundSegment, withBounds: true }),
      this.runSegment(flights, { ...returnSegment, withBounds: true }),
    ]);
    if (!outbound.bounds || !inbound.bounds) {
      outbound = inbound = EMPTY_SEGMENT;
    } else {
      // Bounds of the unfiltered sets suffice: if any pair is compatible, the earliest-arriving outbound and the
      // latest-departing return belong to one, so filtering never moves these bounds. Re-run only when needed.
      const latestReturnDeparture = inbound.bounds.maxDeparture;
      const earliestOutboundArrival = outbound.bounds.minArrival;
      [outbound, inbound] = await Promise.all([
        outbound.bounds.maxArrival < latestReturnDeparture
          ? outbound
          : this.runSegment(flights, { ...outboundSegment, arrivalBefore: latestReturnDeparture }),
        inbound.bounds.minDeparture > earliestOutboundArrival
          ? inbound
          : this.runSegment(flights, { ...returnSegment, departureAfter: earliestOutboundArrival }),
      ]);
      if (outbound.total === 0 || inbound.total === 0) outbound = inbound = EMPTY_SEGMENT;
    }

    return {
      tripType: TripType.RoundTrip,
      currency,
      criteria: {
        departureAirport: route.departureAirport.iata_code,
        arrivalAirport: route.arrivalAirport.iata_code,
        departureDate: query.departureDate,
        returnDate: query.returnDate!,
        passengers: query.passengers,
      },
      filters: toAppliedFilters(query),
      compatibility: { rule: ROUND_TRIP_COMPATIBILITY_RULE, description: ROUND_TRIP_COMPATIBILITY_DESCRIPTION },
      outbound: toPage(outbound, route.departureAirport, route.arrivalAirport, currency, query.page, query.limit),
      return: toPage(inbound, route.arrivalAirport, route.departureAirport, currency, returnPage, returnLimit),
    };
  }

  /** Runs the FLT-11 aggregation for one segment; optionally also returns the time bounds of all its matches. */
  private async runSegment(flights: Model<Flight>, segment: SegmentQuery): Promise<SegmentResult> {
    const [result] = await flights
      .aggregate<{ items: SearchRow[]; count: { total: number }[]; bounds?: SegmentBounds[] }>(
        searchPipeline({
          departureAirport: segment.from.iata_code,
          arrivalAirport: segment.to.iata_code,
          from: segment.day.start,
          to: segment.day.end,
          now: segment.now,
          passengers: segment.passengers,
          skip: (segment.page - 1) * segment.limit,
          limit: segment.limit,
          departureAfter: segment.departureAfter,
          arrivalBefore: segment.arrivalBefore,
          withBounds: segment.withBounds,
          ...segment.refinements,
        }),
      )
      .exec();
    return { items: result?.items ?? [], total: result?.count[0]?.total ?? 0, bounds: result?.bounds?.[0] };
  }

  /** Validates the airport pair against the seeded list, collecting field errors. */
  private async resolveRoute(query: SearchFlightsQueryDto, errors: FieldError[]) {
    if (normalizeAirportCode(query.departureAirport) === normalizeAirportCode(query.arrivalAirport)) {
      errors.push({ field: 'arrivalAirport', messages: ['arrivalAirport must be different from departureAirport'] });
    }
    try {
      const route = await this.airports.requireAirports({
        departureAirport: query.departureAirport,
        arrivalAirport: query.arrivalAirport,
      });
      // GEN-06: every result of this route shows both airports' local times, so both zones must be valid (503).
      assertAirportZones([
        [route.departureAirport.iata_code, route.departureAirport.time_zone],
        [route.arrivalAirport.iata_code, route.arrivalAirport.time_zone],
      ]);
      return route;
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      errors.push(...((error.getResponse() as { errors?: FieldError[] }).errors ?? []));
      return undefined;
    }
  }

  /** UTC range of `date` at `airport`, rejecting impossible dates and dates before today there. */
  private resolveDay(date: string, field: string, airport: Airport, now: Date, errors: FieldError[]): LocalDay | undefined {
    const { iata_code, time_zone } = airport;
    const range = localDateToUtcRange(date, time_zone);
    if (!range.ok && range.error === 'invalid-zone') {
      throw new ServiceUnavailableException(`Airport ${iata_code} has no valid IANA time zone in the reference data`);
    }
    if (!range.ok) {
      errors.push({ field, messages: [`${field} is not a valid calendar date`] });
      return undefined;
    }
    if (date < localToday(time_zone, now)) {
      errors.push({ field, messages: [`${field} cannot be before today at ${iata_code} (${time_zone})`] });
      return undefined;
    }
    return range;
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
 * the departureAirport/arrivalAirport/status/departureTime index), then the shared publicFlightStages (active
 * airline and per-cabin availability, also used by FLT-17 flight details).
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
  /** Round trip (FLT-12): keep only flights departing after / arriving before these instants. */
  departureAfter?: Date;
  arrivalBefore?: Date;
  /** Round trip (FLT-12): also return the departure/arrival bounds of all matches. */
  withBounds?: boolean;
} & Refinements): PipelineStage[] {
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
          ...(input.departureAfter ? [{ departureTime: { $gt: input.departureAfter } }] : []),
          ...(input.arrivalBefore ? [{ arrivalTime: { $lt: input.arrivalBefore } }] : []),
        ],
      },
    },
    ...publicFlightStages(input.now),
    {
      $addFields: {
        cabins: {
          $filter: {
            input: '$cabins',
            as: 'cabin',
            // A cabin is listed only if it can seat every passenger, (FLT-12(c)) matches the requested cabin class,
            // and (FLT-15) its per-passenger fare is inside the inclusive [minPrice, maxPrice] range.
            cond: {
              $and: [
                { $gte: ['$$cabin.availableSeats', input.passengers] },
                ...(input.cabinType !== undefined ? [{ $eq: ['$$cabin.type', input.cabinType] }] : []),
                ...(input.minPrice !== undefined ? [{ $gte: ['$$cabin.price', input.minPrice] }] : []),
                ...(input.maxPrice !== undefined ? [{ $lte: ['$$cabin.price', input.maxPrice] }] : []),
              ],
            },
          },
        },
      },
    },
    { $match: { 'cabins.0': { $exists: true } } },
    ...(input.sort ? [{ $addFields: { sortValue: SORT_VALUES[input.sort] } }] : []),
    {
      $facet: {
        // Sorted before skip/limit, so every page is a slice of the full filtered and sorted result.
        items: [{ $sort: sortStage(input.sort, input.order) }, { $skip: input.skip }, { $limit: input.limit }],
        count: [{ $count: 'total' }],
        ...(input.withBounds
          ? {
              bounds: [{
                $group: {
                  _id: null,
                  minArrival: { $min: '$arrivalTime' },
                  maxArrival: { $max: '$arrivalTime' },
                  minDeparture: { $min: '$departureTime' },
                  maxDeparture: { $max: '$departureTime' },
                },
              }],
            }
          : {}),
      },
    },
  ];
}

/** FLT-15 sort keys: the lowest listed cabin fare, the UTC duration in milliseconds, or the UTC departure instant. */
const SORT_VALUES: Record<FlightSortField, unknown> = {
  [FlightSortField.Price]: { $min: '$cabins.price' },
  [FlightSortField.Duration]: FLIGHT_DURATION_MS,
  [FlightSortField.DepartureTime]: '$departureTime',
};

/** Primary sort (if any), then the documented, always-ascending tie-breaker: departureTime, then _id. */
function sortStage(sort: FlightSortField | undefined, order: SortOrder): Record<string, 1 | -1> {
  const tieBreaker = { departureTime: 1 as const, _id: 1 as const };
  return sort ? { sortValue: order === SortOrder.Desc ? -1 : 1, ...tieBreaker } : tieBreaker;
}

function toRefinements(query: SearchFlightsQueryDto): Refinements {
  return {
    cabinType: query.cabinType,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    sort: query.sort,
    order: query.order ?? SortOrder.Asc,
  };
}

function toAppliedFilters(query: SearchFlightsQueryDto): SearchFiltersDto {
  return {
    minPrice: query.minPrice ?? null,
    maxPrice: query.maxPrice ?? null,
    sort: query.sort ?? null,
    order: query.sort ? query.order ?? SortOrder.Asc : null,
    cabinType: query.cabinType ?? null,
  };
}

/** FLT-15 cross-field rules (single-field rules are in the DTO). */
function refinementErrors(query: SearchFlightsQueryDto): FieldError[] {
  const errors: FieldError[] = [];
  if (query.minPrice !== undefined && query.maxPrice !== undefined && query.minPrice > query.maxPrice) {
    errors.push({ field: 'minPrice', messages: ['minPrice cannot exceed maxPrice'] });
  }
  if (query.order !== undefined && query.sort === undefined) {
    errors.push({ field: 'order', messages: ['order requires sort (price, duration or departureTime)'] });
  }
  return errors;
}

function toPage(
  segment: SegmentResult,
  departure: Airport,
  arrival: Airport,
  currency: string,
  page: number,
  limit: number,
): FlightSearchResponseDto {
  return {
    currency,
    items: segment.items.map((row) => toSearchResult(row, departure.time_zone, arrival.time_zone, currency)),
    total: segment.total,
    page,
    limit,
    totalPages: Math.ceil(segment.total / limit),
  };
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
    schedule: toFlightSchedule(row, departureZone, arrivalZone),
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
