import { BadRequestException, ConflictException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airline } from '../airlines/schemas/airline.schema';
import { FlightStatus } from '../flights/flight-status';
import { TripType } from '../flights/round-trip';
import { Flight } from '../flights/schemas/flight.schema';
import { CreateFlightBookingSummaryDto } from './dto/create-flight-booking-summary.dto';
import { FlightBookingSummaryService } from './flight-booking-summary.service';

const now = new Date('2030-01-01T00:00:00.000Z');

function query<T>(result: T) {
  const chain = {
    select: jest.fn(),
    exec: jest.fn(async () => result),
  };
  chain.select.mockReturnValue(chain);
  return chain;
}

function makeFlight(flightNumber: string, departure: string, arrival: string) {
  const airlineId = new Types.ObjectId();
  const cabinId = new Types.ObjectId();
  return {
    _id: new Types.ObjectId(),
    flightNumber,
    airlineId,
    status: FlightStatus.Scheduled,
    departureTime: new Date(departure),
    arrivalTime: new Date(arrival),
    departureAirport: 'CAI',
    arrivalAirport: 'LHR',
    cabins: [
      {
        _id: cabinId,
        type: 'Economy',
        price: 25_000,
        currency: 'EGP',
        maxBaggageWeightKg: 23,
        extraBaggage: null,
      },
    ],
  };
}

describe('FlightBookingSummaryService (FLT-21)', () => {
  const outbound = makeFlight(
    'MS777',
    '2030-02-01T10:00:00Z',
    '2030-02-01T14:00:00Z',
  );
  const inbound = makeFlight(
    'MS778',
    '2030-02-05T10:00:00Z',
    '2030-02-05T14:00:00Z',
  );
  const airlines = new Map([
    [
      outbound.airlineId.toString(),
      {
        name: 'Wayora Air',
        code: 'WA',
        status: ProviderStatus.Active,
        baggagePolicy: {
          extraBagPrice: 500,
          currency: 'EGP',
          maxExtraBagsPerPassenger: 2,
        },
      },
    ],
    [
      inbound.airlineId.toString(),
      {
        name: 'Wayora Air',
        code: 'WA',
        status: ProviderStatus.Active,
        baggagePolicy: {
          extraBagPrice: 500,
          currency: 'EGP',
          maxExtraBagsPerPassenger: 2,
        },
      },
    ],
  ]);
  const findFlight = jest.fn((id: string) =>
    query(
      [outbound, inbound].find((flight) => flight._id.toString() === id) ??
        null,
    ),
  );
  const findAirline = jest.fn((id: Types.ObjectId) =>
    query(airlines.get(id.toString()) ?? null),
  );
  const flights = { findById: findFlight } as unknown as Model<Flight>;
  const airlineModel = { findById: findAirline } as unknown as Model<Airline>;
  const currency = {
    getCurrency: jest.fn(async () => 'EGP'),
  } as unknown as PlatformCurrencyService;
  const service = new FlightBookingSummaryService(
    currency,
    flights,
    airlineModel,
    { now: () => now },
  );
  const onePassenger = {
    firstName: '  Sara ',
    lastName: ' Ali ',
    email: 'SARA@example.com ',
    dateOfBirth: '1990-04-10',
    passportOrIdNumber: 'A12345678',
    extraBags: 1,
    extraBagWeightsKg: [12.5],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    (outbound as { status: FlightStatus }).status = FlightStatus.Scheduled;
    (inbound as { status: FlightStatus }).status = FlightStatus.Scheduled;
  });

  it('returns passenger, cabin and baggage details with a server-calculated one-way total', async () => {
    const summary = await service.createSummary({
      flightId: outbound._id.toString(),
      cabinId: outbound.cabins[0]._id.toString(),
      passengers: [onePassenger],
    } as CreateFlightBookingSummaryDto);

    expect(summary.tripType).toBe(TripType.OneWay);
    expect(summary.passengers[0]).toMatchObject({
      firstName: 'Sara',
      lastName: 'Ali',
      email: 'sara@example.com',
      baggageFee: { value: 500, currency: 'EGP' },
    });
    expect(summary.passengers[0]).not.toHaveProperty('dateOfBirth');
    expect(summary.passengers[0]).not.toHaveProperty('passportOrIdNumber');
    expect(summary.segments[0]).toMatchObject({
      flight: { flightNumber: 'MS777', airline: { name: 'Wayora Air' } },
      cabin: { type: 'Economy' },
      extraBaggage: { value: 500, passengers: [{ bags: 1 }] },
    });
    expect(summary.priceBreakdown).toEqual({
      fare: { value: 25_000, currency: 'EGP' },
      extraBaggage: { value: 500, currency: 'EGP' },
      total: { value: 25_500, currency: 'EGP' },
    });
    expect(findFlight).toHaveBeenCalledTimes(1);
  });

  it('combines both round-trip segments into one summary and one total', async () => {
    const summary = await service.createSummary({
      tripType: TripType.RoundTrip,
      flightId: outbound._id.toString(),
      cabinId: outbound.cabins[0]._id.toString(),
      returnFlightId: inbound._id.toString(),
      returnCabinId: inbound.cabins[0]._id.toString(),
      passengers: [onePassenger],
    } as CreateFlightBookingSummaryDto);

    expect(summary.tripType).toBe(TripType.RoundTrip);
    expect(summary.segments.map((segment) => segment.direction)).toEqual([
      'outbound',
      'return',
    ]);
    expect(summary.priceBreakdown).toEqual({
      fare: { value: 50_000, currency: 'EGP' },
      extraBaggage: { value: 1_000, currency: 'EGP' },
      total: { value: 51_000, currency: 'EGP' },
    });
  });

  it('rejects a baggage quantity above the cabin policy', async () => {
    await expect(
      service.createSummary({
        flightId: outbound._id.toString(),
        cabinId: outbound.cabins[0]._id.toString(),
        passengers: [{ ...onePassenger, extraBags: 3 }],
      } as CreateFlightBookingSummaryDto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects missing and overweight extra-bag weights with field errors', async () => {
    const request = {
      flightId: outbound._id.toString(),
      cabinId: outbound.cabins[0]._id.toString(),
      passengers: [onePassenger],
    } as CreateFlightBookingSummaryDto;
    await expect(service.createSummary({
      ...request,
      passengers: [{ ...onePassenger, extraBagWeightsKg: [] }],
    })).rejects.toMatchObject({ response: { field: 'passengers.0.extraBagWeightsKg' } });
    await expect(service.createSummary({
      ...request,
      passengers: [{ ...onePassenger, extraBagWeightsKg: [23.1] }],
    })).rejects.toMatchObject({ response: { field: 'passengers.0.extraBagWeightsKg.0' } });
  });

  it('rejects cancelled flights and incomplete round-trip selection', async () => {
    (outbound as { status: FlightStatus }).status = FlightStatus.Cancelled;
    await expect(
      service.createSummary({
        flightId: outbound._id.toString(),
        cabinId: outbound.cabins[0]._id.toString(),
        passengers: [onePassenger],
      } as CreateFlightBookingSummaryDto),
    ).rejects.toBeInstanceOf(ConflictException);

    (outbound as { status: FlightStatus }).status = FlightStatus.Scheduled;
    await expect(
      service.createSummary({
        tripType: TripType.RoundTrip,
        flightId: outbound._id.toString(),
        cabinId: outbound.cabins[0]._id.toString(),
        passengers: [onePassenger],
      } as CreateFlightBookingSummaryDto),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
