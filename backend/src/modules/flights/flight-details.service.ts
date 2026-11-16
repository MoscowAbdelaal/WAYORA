import { Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { AirportReferenceService } from './airport-reference.service';
import { requireFlightSchedule, utcOffsetAt, utcToLocalTime } from './airport-time';
import { CabinType } from './cabin-type';
import { AirportDto } from './dto/airport-response.dto';
import { FlightDetailsEndpointDto, FlightDetailsResponseDto } from './dto/flight-details-response.dto';
import { PublicFlightRow, publicFlightByIdStages } from './flight-availability.pipeline';
import { assertStoredCabinCurrency } from './flight-cabins.service';
import { FlightCancellationPolicyService } from './flight-cancellation-policy.service';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { Flight } from './schemas/flight.schema';

const CABIN_ORDER = Object.values(CabinType);

/**
 * Public flight details (FLT-17). A flight is visible exactly when public search could list it: effectively
 * Scheduled (bookableFlightFilter, FLT-30) and operated by an active airline. Every other case (Cancelled,
 * departed, overdue, deactivated airline, unknown or malformed ID) is the same 404, so hidden flights are not
 * revealed. Availability, airline and cabin fields come from the shared search stages (publicFlightStages).
 */
@Injectable()
export class FlightDetailsService {
  constructor(
    private readonly airports: AirportReferenceService,
    private readonly policies: FlightCancellationPolicyService,
    private readonly platformCurrency: PlatformCurrencyService,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  async getPublicFlight(flightId: string, now = this.clock.now()): Promise<FlightDetailsResponseDto> {
    const flights = this.requireFlights();
    if (!Types.ObjectId.isValid(flightId)) throw flightNotFound();
    const [row] = await flights
      .aggregate<PublicFlightRow>(publicFlightByIdStages(new Types.ObjectId(flightId), now))
      .exec();
    if (!row) throw flightNotFound();

    const [currency, airports, { policy }] = await Promise.all([
      this.platformCurrency.getCurrency(),
      this.airports.describeAirports([row.departureAirport, row.arrivalAirport]),
      this.policies.getPolicyForFlight(flightId),
    ]);

    const departureAirport = airports.get(row.departureAirport)!;
    const arrivalAirport = airports.get(row.arrivalAirport)!;
    // GEN-06: an airport without a valid IANA zone is a 503 (logged), never a wrong local time.
    const schedule = requireFlightSchedule(row, departureAirport.time_zone, arrivalAirport.time_zone);

    return {
      flightId: row._id.toString(),
      flightNumber: row.flightNumber,
      airline: { id: row.airline._id.toString(), name: row.airline.name, code: row.airline.code, logoUrl: row.airline.logo?.url ?? '' },
      departure: toEndpoint(departureAirport, row.departureTime),
      arrival: toEndpoint(arrivalAirport, row.arrivalTime),
      durationMinutes: schedule.durationMinutes,
      schedule,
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
            soldOut: cabin.availableSeats === 0,
            freeBaggageAllowance: cabin.freeBaggageAllowance,
            maxBaggageWeightKg: cabin.maxBaggageWeightKg,
          };
        }),
      cancellationPolicy: policy,
    };
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights) {
      throw new ServiceUnavailableException('Flight details are unavailable because the database is not configured');
    }
    return this.flights;
  }
}

function toEndpoint(airport: AirportDto, time: Date): FlightDetailsEndpointDto {
  return {
    airport: {
      iataCode: airport.iata_code,
      name: airport.name,
      city: { id: airport.city.city_id, name: airport.city.name },
      country: { code: airport.country.code, name: airport.country.name },
    },
    time: time.toISOString(),
    localTime: utcToLocalTime(time, airport.time_zone),
    timeZone: airport.time_zone,
    utcOffset: utcOffsetAt(time, airport.time_zone),
  };
}

/** One response for every non-public case, so a hidden flight is indistinguishable from a missing one. */
function flightNotFound(): NotFoundException {
  return new NotFoundException('Flight not found');
}
