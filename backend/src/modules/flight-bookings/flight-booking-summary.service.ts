import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airline } from '../airlines/schemas/airline.schema';
import { FLIGHT_CLOCK, systemFlightClock } from '../flights/flight-clock';
import type { FlightClock } from '../flights/flight-clock';
import { assertFlightAllows } from '../flights/flight-status';
import { isRoundTripCompatible, TripType } from '../flights/round-trip';
import { Flight } from '../flights/schemas/flight.schema';
import { Airport } from '../../common/reference/airport.schema';
import { toFlightSchedule } from '../flights/airport-time';
import { CreateFlightBookingSummaryDto } from './dto/create-flight-booking-summary.dto';
import { calculateBookingPrice, normalizePassengers } from './booking-pricing';

@Injectable()
export class FlightBookingSummaryService {
  constructor(
    private readonly currency: PlatformCurrencyService,
    @Optional()
    @InjectModel(Flight.name)
    private readonly flights?: Model<Flight>,
    @Optional()
    @InjectModel(Airline.name)
    private readonly airlines?: Model<Airline>,
    @Optional()
    @Inject(FLIGHT_CLOCK)
    private readonly clock: FlightClock = systemFlightClock,
    @Optional()
    @InjectModel(Airport.name)
    private readonly airports?: Model<Airport>,
  ) {}

  /** Returns a server-priced preview only. It never creates a booking or changes held/booked inventory. */
  async createSummary(input: CreateFlightBookingSummaryDto) {
    const flights = this.requireFlights();
    const isReturn = (input.tripType ?? TripType.OneWay) === TripType.RoundTrip;
    if (
      isReturn !== Boolean(input.returnFlightId && input.returnCabinId) ||
      Boolean(input.returnFlightId) !== Boolean(input.returnCabinId)
    ) {
      throw new BadRequestException(
        'Round-trip summaries require both returnFlightId and returnCabinId',
      );
    }
    if (input.flightId === input.returnFlightId)
      throw new BadRequestException(
        'A flight cannot be both segments of a round trip',
      );

    const outbound = await flights
      .findById(input.flightId)
      .select(
        'flightNumber airlineId status departureTime arrivalTime departureAirport arrivalAirport cabins',
      )
      .exec();
    if (!outbound) throw new NotFoundException('Flight not found');
    assertFlightAllows(outbound, 'book', this.clock.now());
    const outboundAirline = await this.getActiveAirline(outbound.airlineId);
    const outboundCabin = outbound.cabins.find((cabin) =>
      cabin._id.equals(input.cabinId),
    );
    if (!outboundCabin) throw new NotFoundException('Cabin not found');

    let inbound: typeof outbound | undefined;
    let inboundAirline: Airline | undefined;
    let inboundCabin: (typeof outbound.cabins)[number] | undefined;
    if (isReturn) {
      inbound =
        (await flights
          .findById(input.returnFlightId)
          .select(
            'flightNumber airlineId status departureTime arrivalTime departureAirport arrivalAirport cabins',
          )
          .exec()) ?? undefined;
      if (!inbound) throw new NotFoundException('Return flight not found');
      assertFlightAllows(inbound, 'book', this.clock.now());
      if (!isRoundTripCompatible(outbound, inbound))
        throw new ConflictException(
          'The return flight must depart after the outbound flight arrives',
        );
      inboundAirline = await this.getActiveAirline(inbound.airlineId);
      inboundCabin = inbound.cabins.find((cabin) =>
        cabin._id.equals(input.returnCabinId),
      );
      if (!inboundCabin) throw new NotFoundException('Return cabin not found');
    }

    const passengers = normalizePassengers(input.passengers);
    const outboundBaggage =
      outboundCabin.extraBaggage ?? outboundAirline.baggagePolicy;
    const inboundBaggage = inboundCabin
      ? (inboundCabin.extraBaggage ?? inboundAirline?.baggagePolicy)
      : null;
    const configuredCurrency = await this.currency.getCurrency();
    const pricing = calculateBookingPrice(
      passengers,
      [
        {
          cabinPrice: outboundCabin.price,
          cabinCurrency: outboundCabin.currency,
          maxBaggageWeightKg: outboundCabin.maxBaggageWeightKg,
          baggagePolicy: outboundBaggage,
        },
        ...(inboundCabin
          ? [
              {
                cabinPrice: inboundCabin.price,
                cabinCurrency: inboundCabin.currency,
                maxBaggageWeightKg: inboundCabin.maxBaggageWeightKg,
                baggagePolicy: inboundBaggage,
              },
            ]
          : []),
      ],
      configuredCurrency,
    );

    const zones = await this.airportZones([outbound, ...(inbound ? [inbound] : [])]);
    const segments = [
      this.toSegment(
        'outbound',
        zones,
        outbound,
        outboundAirline,
        outboundCabin,
        pricing.fareBySegment[0],
        pricing.baggageBySegment[0],
        passengers,
      ),
      ...(inbound && inboundAirline && inboundCabin
        ? [
            this.toSegment(
              'return',
              zones,
              inbound,
              inboundAirline,
              inboundCabin,
              pricing.fareBySegment[1],
              pricing.baggageBySegment[1],
              passengers,
            ),
          ]
        : []),
    ];
    return {
      tripType: isReturn ? TripType.RoundTrip : TripType.OneWay,
      // Do not echo date of birth or passport/ID number in the summary response.
      passengers: passengers.map((passenger, index) => ({
        firstName: passenger.firstName,
        lastName: passenger.lastName,
        email: passenger.email,
        extraBags: passenger.extraBags,
        extraBagWeightsKg: passenger.extraBagWeightsKg,
        baggageFee: {
          value: pricing.baggageByPassenger[index],
          currency: configuredCurrency,
        },
      })),
      segments,
      priceBreakdown: {
        fare: {
          value: pricing.fareBySegment.reduce(
            (total, amount) => total + amount,
            0,
          ),
          currency: configuredCurrency,
        },
        extraBaggage: {
          value: pricing.baggageByPassenger.reduce(
            (total, amount) => total + amount,
            0,
          ),
          currency: configuredCurrency,
        },
        total: pricing.total,
      },
    };
  }

  private toSegment(
    direction: 'outbound' | 'return',
    zones: Map<string, string>,
    flight: Flight & { _id: Types.ObjectId },
    airline: Airline,
    cabin: Flight['cabins'][number],
    fareValue: number,
    baggageValue: number,
    passengers: ReturnType<typeof normalizePassengers>,
  ) {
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
        // GEN-06 date-time convention; local fields are null if an airport's reference time zone is invalid.
        schedule: toFlightSchedule(
          flight,
          zones.get(flight.departureAirport),
          zones.get(flight.arrivalAirport),
        ),
      },
      cabin: {
        id: cabin._id.toString(),
        type: cabin.type,
        pricePerPassenger: { value: cabin.price, currency: cabin.currency },
      },
      fare: { value: fareValue, currency: cabin.currency },
      extraBaggage: {
        value: baggageValue,
        currency: cabin.currency,
        maxWeightPerBagKg: cabin.maxBaggageWeightKg,
        passengers: passengers.map((passenger, index) => ({
          passengerIndex: index,
          firstName: passenger.firstName,
          lastName: passenger.lastName,
          bags: passenger.extraBags,
          weightsKg: passenger.extraBagWeightsKg,
        })),
      },
    };
  }

  /** IANA time zones of the segments' airports from the seeded reference data, in one query (GEN-06). */
  private async airportZones(flights: Flight[]): Promise<Map<string, string>> {
    if (!this.airports) return new Map();
    const codes = [
      ...new Set(flights.flatMap((flight) => [flight.departureAirport, flight.arrivalAirport])),
    ];
    const airports = await this.airports
      .find({ iata_code: { $in: codes } }, { _id: 0, iata_code: 1, time_zone: 1 })
      .lean<Pick<Airport, 'iata_code' | 'time_zone'>[]>()
      .exec();
    return new Map(airports.map((airport) => [airport.iata_code, airport.time_zone]));
  }

  private async getActiveAirline(airlineId: Types.ObjectId): Promise<Airline> {
    const airline = await this.requireAirlines()
      .findById(airlineId)
      .select('name code status baggagePolicy')
      .exec();
    if (!airline || airline.status !== ProviderStatus.Active)
      throw new ConflictException(
        'Flights from inactive airlines cannot be booked',
      );
    return airline;
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights)
      throw new ServiceUnavailableException(
        'Flight summaries are unavailable because the database is not configured',
      );
    return this.flights;
  }
  private requireAirlines(): Model<Airline> {
    if (!this.airlines)
      throw new ServiceUnavailableException(
        'Flight summaries are unavailable because the database is not configured',
      );
    return this.airlines;
  }
}
