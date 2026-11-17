import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import { Airport } from '../../common/reference/airport.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User } from '../auth/schemas/user.schema';
import { AirportReferenceService } from './airport-reference.service';
import { LocalTimeError, localTimeToUtc, requireFlightSchedule, utcToLocalTime } from './airport-time';
import { CreateFlightDto } from './dto/create-flight.dto';
import { FlightResponseDto } from './dto/flight-response.dto';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { FlightStatus, effectiveFlightStatus } from './flight-status';
import { Flight, FlightDocument } from './schemas/flight.schema';

export interface FieldError {
  field: string;
  messages: string[];
}

@Injectable()
export class FlightsService {
  constructor(
    private readonly airports: AirportReferenceService,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  /**
   * Creates a Scheduled flight for the authenticated airline moderator's own airline (FLT-03).
   * The whole submission is validated before anything is written.
   */
  async create(actor: AuthenticatedUser, input: CreateFlightDto): Promise<FlightResponseDto> {
    const flights = this.requireModel(this.flights);
    const airline = await this.resolveOwnAirline(actor.id);

    const errors: FieldError[] = [];
    if (!input.flightNumber.startsWith(airline.code)) {
      errors.push({
        field: 'flightNumber',
        messages: [`flightNumber must start with your airline code ${airline.code} (e.g. ${airline.code}985)`],
      });
    }
    if (input.departureAirport === input.arrivalAirport) {
      errors.push({ field: 'arrivalAirport', messages: ['arrivalAirport must be different from departureAirport'] });
    }

    const resolved = await this.resolveAirports(input, errors);
    let departure: { utc: Date; localDate: string } | undefined;
    let arrival: { utc: Date } | undefined;
    if (resolved) {
      departure = convertLocalTime('departureTime', input.departureTime, resolved.departureAirport, errors);
      arrival = convertLocalTime('arrivalTime', input.arrivalTime, resolved.arrivalAirport, errors);
    }
    const now = this.clock.now();
    if (departure && departure.utc.getTime() <= now.getTime()) {
      errors.push({ field: 'departureTime', messages: ['departureTime must be in the future'] });
    }
    if (departure && arrival && arrival.utc.getTime() <= departure.utc.getTime()) {
      errors.push({ field: 'arrivalTime', messages: ['arrivalTime must be later than departureTime (compared in UTC)'] });
    }
    if (errors.length > 0 || !resolved || !departure || !arrival) throw validationFailed(errors);

    const record = {
      flightNumber: input.flightNumber,
      airlineId: airline._id,
      departureAirport: input.departureAirport,
      arrivalAirport: input.arrivalAirport,
      departureTime: departure.utc,
      arrivalTime: arrival.utc,
      departureLocalDate: departure.localDate,
      status: FlightStatus.Scheduled,
    };
    if (await flights.exists({
      airlineId: record.airlineId,
      flightNumber: record.flightNumber,
      departureLocalDate: record.departureLocalDate,
    })) {
      throw duplicateFlight(record.departureLocalDate);
    }

    try {
      const flight = await flights.create(record);
      return toFlightResponse(flight, resolved.departureAirport.time_zone, resolved.arrivalAirport.time_zone, now);
    } catch (error) {
      if (isDuplicateKeyError(error)) throw duplicateFlight(record.departureLocalDate);
      throw error;
    }
  }

  /**
   * Loads the moderator's persisted airline assignment; client-supplied airline IDs are never used.
   * Unassigned moderators, missing airlines, and deactivated airlines are rejected with 403.
   */
  async resolveOwnAirline(userId: string, action = 'create flights') {
    const users = this.requireModel(this.users);
    const airlines = this.requireModel(this.airlines);
    const user = await users.findById(userId).select('assignedProviderId');
    const airlineId = user?.assignedProviderId;
    if (!airlineId || !Types.ObjectId.isValid(airlineId)) {
      throw new ForbiddenException('Your moderator account is not assigned to an airline');
    }
    const airline = await airlines.findById(airlineId).select('code status');
    if (!airline) throw new ForbiddenException('Your moderator account is not assigned to an existing airline');
    if ((airline.status ?? ProviderStatus.Active) !== ProviderStatus.Active) {
      throw new ForbiddenException(`Your airline has been deactivated and cannot ${action}`);
    }
    return airline;
  }

  /** Validates both airports against the seeded list, collecting field errors instead of failing fast. */
  private async resolveAirports(
    input: CreateFlightDto,
    errors: FieldError[],
  ): Promise<{ departureAirport: Airport; arrivalAirport: Airport } | undefined> {
    try {
      return await this.airports.requireAirports({
        departureAirport: input.departureAirport,
        arrivalAirport: input.arrivalAirport,
      });
    } catch (error) {
      if (!(error instanceof BadRequestException)) throw error;
      const response = error.getResponse() as { errors?: FieldError[] };
      errors.push(...(response.errors ?? []));
      return undefined;
    }
  }

  private requireModel<T>(model: Model<T> | undefined): Model<T> {
    if (!model) {
      throw new ServiceUnavailableException('Flight creation is unavailable because the database is not configured');
    }
    return model;
  }
}

const LOCAL_TIME_MESSAGES: Record<LocalTimeError, (field: string, airport: Airport) => string> = {
  'invalid-format': (field) => `${field} must use the format YYYY-MM-DDTHH:mm without a UTC offset`,
  'invalid-date': (field) => `${field} is not a valid calendar date and time`,
  'invalid-zone': (_field, airport) => `Airport ${airport.iata_code} has no valid IANA time zone in the reference data`,
  nonexistent: (field, airport) =>
    `${field} does not exist in ${airport.iata_code} local time (${airport.time_zone}) because of a daylight-saving change`,
  ambiguous: (field, airport) =>
    `${field} occurs twice in ${airport.iata_code} local time (${airport.time_zone}) because of a daylight-saving change; choose an unambiguous time`,
};

export function convertLocalTime(field: string, local: string, airport: Airport, errors: FieldError[]) {
  const result = localTimeToUtc(local, airport.time_zone);
  if (result.ok) return result;
  if (result.error === 'invalid-zone') {
    throw new ServiceUnavailableException(LOCAL_TIME_MESSAGES['invalid-zone'](field, airport));
  }
  errors.push({ field, messages: [LOCAL_TIME_MESSAGES[result.error](field, airport)] });
  return undefined;
}

/** `status` is the effective status at `now` (FLT-30), so an overdue Scheduled flight is reported as Departed. */
export function toFlightResponse(
  flight: FlightDocument,
  departureZone: string,
  arrivalZone: string,
  now: Date,
): FlightResponseDto {
  // GEN-06: a single-flight response never shows a guessed local time; an invalid zone is a 503.
  const schedule = requireFlightSchedule(flight, departureZone, arrivalZone);
  return {
    id: flight._id.toString(),
    flightNumber: flight.flightNumber,
    airlineId: flight.airlineId.toString(),
    departureAirport: flight.departureAirport,
    arrivalAirport: flight.arrivalAirport,
    departureTime: flight.departureTime.toISOString(),
    arrivalTime: flight.arrivalTime.toISOString(),
    departureLocalTime: utcToLocalTime(flight.departureTime, departureZone),
    arrivalLocalTime: utcToLocalTime(flight.arrivalTime, arrivalZone),
    schedule,
    status: effectiveFlightStatus(flight, now),
  };
}

export function validationFailed(errors: FieldError[]): BadRequestException {
  return new BadRequestException({ message: errors.flatMap((error) => error.messages), errors });
}

export function duplicateFlight(departureLocalDate: string): ConflictException {
  const message = `Your airline already has this flight number departing on ${departureLocalDate} (departure airport local date)`;
  return new ConflictException({ message: [message], errors: [{ field: 'flightNumber', messages: [message] }] });
}

export function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
