import { BadRequestException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, PipelineStage, Types } from 'mongoose';
import { Airline } from '../airlines/schemas/airline.schema';
import { ExtraBaggagePolicy } from '../airlines/schemas/extra-baggage-policy.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { AirportReferenceService } from './airport-reference.service';
import { requireFlightSchedule, toFlightSchedule } from './airport-time';
import { CabinType } from './cabin-type';
import { ListAirlineFlightsQueryDto } from './dto/list-airline-flights-query.dto';
import { ManagedFlightDto, ManagedFlightListResponseDto } from './dto/managed-flight-response.dto';
import { cabinActiveHeldSeats, cabinSeatsRemaining, expiredHoldsStage } from './flight-availability.pipeline';
import { resolveExtraBaggageRules } from './flight-baggage.service';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { FlightStatus, effectiveFlightStatus } from './flight-status';
import { FlightsService } from './flights.service';
import { Flight } from './schemas/flight.schema';

const CABIN_ORDER = Object.values(CabinType);

interface ManagedFlightRow {
  _id: Types.ObjectId;
  flightNumber: string;
  airlineId: Types.ObjectId;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: Date;
  arrivalTime: Date;
  status: FlightStatus;
  cancelledAt?: Date | null;
  cabins: {
    _id: Types.ObjectId;
    type: CabinType;
    totalSeats: number;
    bookedSeats: number;
    heldSeats: number;
    seatsRemaining: number;
    price: number;
    currency: string;
    freeBaggageAllowance: number;
    maxBaggageWeightKg: number;
    extraBaggage: ExtraBaggagePolicy | null;
  }[];
}

type Zones = (code: string) => string | null | undefined;

/**
 * Read side of the airline moderator's flight-management screens (FLT-03/04/05/06/08, FLT-30): every flight of the
 * moderator's own airline, in any status, with cabin inventory and the extra-baggage rules in force.
 *
 * Authorization follows the other moderator endpoints: the airline comes from the persisted assignment
 * (FlightsService.resolveOwnAirline: unassigned, missing or deactivated airline -> 403), and every query is scoped
 * to that airline, so another airline's flight is indistinguishable from a missing one (404). Read-only.
 */
@Injectable()
export class AirlineFlightsService {
  constructor(
    private readonly flightsService: FlightsService,
    private readonly airports: AirportReferenceService,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  /** A page of the airline's flights, latest departure first (GEN-05: default 10 per page). */
  async list(actor: AuthenticatedUser, query: ListAirlineFlightsQueryDto): Promise<ManagedFlightListResponseDto> {
    const now = this.clock.now();
    const airline = await this.flightsService.resolveOwnAirline(actor.id, 'view flights');
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const [result] = await this.require(this.flights)
      .aggregate<{ items: ManagedFlightRow[]; total: { count: number }[] }>([
        { $match: { airlineId: airline._id } },
        { $sort: { departureTime: -1, _id: -1 } },
        {
          $facet: {
            items: [{ $skip: (page - 1) * limit }, { $limit: limit }, ...managedFlightStages(now)] as PipelineStage.FacetPipelineStage[],
            total: [{ $count: 'count' }],
          },
        },
      ])
      .exec();
    const rows = result?.items ?? [];
    const total = result?.total[0]?.count ?? 0;
    const [zones, baggagePolicy] = await Promise.all([this.listZones(rows), this.airlineBaggagePolicy(airline._id)]);

    return {
      items: rows.map((row) => toManagedFlight(row, toFlightSchedule(row, zones(row.departureAirport), zones(row.arrivalAirport)), baggagePolicy, now)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /** One flight of the airline in any status; 404 for unknown, malformed and other airlines' IDs. */
  async get(actor: AuthenticatedUser, flightId: string): Promise<ManagedFlightDto> {
    const now = this.clock.now();
    const airline = await this.flightsService.resolveOwnAirline(actor.id, 'view flights');
    if (!Types.ObjectId.isValid(flightId)) throw flightNotFound();
    const [row] = await this.require(this.flights)
      .aggregate<ManagedFlightRow>([
        { $match: { _id: new Types.ObjectId(flightId), airlineId: airline._id } },
        ...managedFlightStages(now),
      ])
      .exec();
    if (!row) throw flightNotFound();

    let resolved: { departureAirport: { time_zone: string }; arrivalAirport: { time_zone: string } };
    try {
      resolved = await this.airports.requireAirports({ departureAirport: row.departureAirport, arrivalAirport: row.arrivalAirport });
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw new ServiceUnavailableException("The flight's airports are missing from the airport reference data");
      }
      throw error;
    }
    // GEN-06: a single-flight response never shows a guessed local time; an invalid zone is a 503.
    const schedule = requireFlightSchedule(row, resolved.departureAirport.time_zone, resolved.arrivalAirport.time_zone);
    return toManagedFlight(row, schedule, await this.airlineBaggagePolicy(airline._id), now);
  }

  /** Time zones of every airport on the page in one read. Missing reference records give null local times (GEN-06 lists). */
  private async listZones(rows: ManagedFlightRow[]): Promise<Zones> {
    if (rows.length === 0) return () => null;
    try {
      const described = await this.airports.describeAirports(rows.flatMap((row) => [row.departureAirport, row.arrivalAirport]));
      return (code) => described.get(code)?.time_zone;
    } catch (error) {
      if (error instanceof ServiceUnavailableException) return () => null;
      throw error;
    }
  }

  private async airlineBaggagePolicy(airlineId: Types.ObjectId): Promise<ExtraBaggagePolicy | null> {
    const airline = await this.require(this.airlines).findById(airlineId).select('baggagePolicy').lean().exec();
    return (airline?.baggagePolicy as ExtraBaggagePolicy | null | undefined) ?? null;
  }

  private require<T>(model: Model<T> | undefined): Model<T> {
    if (!model) throw new ServiceUnavailableException('Flight management is unavailable because the database is not configured');
    return model;
  }
}

/** Seat counts per cabin with expired, unreleased holds discounted (the FLT-22 rule used by search and FLT-29). */
function managedFlightStages(now: Date): PipelineStage[] {
  return [
    expiredHoldsStage(now),
    {
      $project: {
        flightNumber: 1,
        airlineId: 1,
        departureAirport: 1,
        arrivalAirport: 1,
        departureTime: 1,
        arrivalTime: 1,
        status: 1,
        cancelledAt: 1,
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
              price: '$$cabin.price',
              currency: '$$cabin.currency',
              freeBaggageAllowance: '$$cabin.freeBaggageAllowance',
              maxBaggageWeightKg: '$$cabin.maxBaggageWeightKg',
              extraBaggage: { $ifNull: ['$$cabin.extraBaggage', null] },
            },
          },
        },
      },
    } as PipelineStage.Project,
  ];
}

function toManagedFlight(
  row: ManagedFlightRow,
  schedule: ManagedFlightDto['schedule'],
  airlineBaggage: ExtraBaggagePolicy | null,
  now: Date,
): ManagedFlightDto {
  return {
    id: row._id.toString(),
    flightNumber: row.flightNumber,
    airlineId: row.airlineId.toString(),
    departureAirport: row.departureAirport,
    arrivalAirport: row.arrivalAirport,
    schedule,
    status: effectiveFlightStatus(row, now),
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    cabins: [...row.cabins]
      .sort((a, b) => CABIN_ORDER.indexOf(a.type) - CABIN_ORDER.indexOf(b.type))
      .map((cabin) => {
        const rules = resolveExtraBaggageRules(cabin, airlineBaggage);
        return {
          id: cabin._id.toString(),
          type: cabin.type,
          totalSeats: cabin.totalSeats,
          bookedSeats: cabin.bookedSeats,
          heldSeats: cabin.heldSeats,
          seatsRemaining: cabin.seatsRemaining,
          price: cabin.price,
          currency: cabin.currency,
          freeBaggageAllowance: cabin.freeBaggageAllowance,
          maxBaggageWeightKg: cabin.maxBaggageWeightKg,
          extraBaggage: {
            source: rules.source,
            extraBagPrice: rules.extraBagPrice,
            currency: rules.currency,
            maxExtraBagsPerPassenger: rules.maxExtraBagsPerPassenger,
          },
        };
      }),
  };
}

function flightNotFound(): NotFoundException {
  return new NotFoundException('Flight not found');
}
