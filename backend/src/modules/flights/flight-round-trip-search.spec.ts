import { BadRequestException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { loadReferenceDatasets, seedReferenceData } from '../../database/seeds/reference-data.seeder';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { AirportReferenceService } from './airport-reference.service';
import { CabinType } from './cabin-type';
import { RoundTripSearchResponseDto } from './dto/flight-search-response.dto';
import { SearchFlightsQueryDto } from './dto/search-flights-query.dto';
import type { FlightClock } from './flight-clock';
import { FlightSearchService } from './flight-search.service';
import { FlightStatus } from './flight-status';
import { ROUND_TRIP_COMPATIBILITY_RULE, TripType, isRoundTripCompatible } from './round-trip';
import { Flight, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

// FLT-19 (#159) makes booking passengers required; ignored by the current minimal booking schema.
const WITH_PASSENGER: Record<string, unknown> = {
  passengers: [{ firstName: 'Test', lastName: 'Passenger', email: 'passenger@example.com', extraBags: 0 }],
};

/** Fixed clock: 2030-12-01 12:00 in Cairo (UTC+2), 10:00 in London, 05:00 in New York, 19:00 in Tokyo. */
const NOW = new Date('2030-12-01T10:00:00.000Z');

describe('Round-trip flight search (FLT-12)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let bookings: Model<FlightBooking>;
  let service: FlightSearchService;
  let egyptAir: Types.ObjectId;
  let currentTime = NOW;
  const clock: FlightClock = { now: () => currentTime };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-round-trip-test' }).asPromise();
    const airports = connection.model(Airport.name, AirportSchema) as unknown as Model<Airport>;
    const cities = connection.model(City.name, CitySchema) as unknown as Model<City>;
    const countries = connection.model(Country.name, CountrySchema) as unknown as Model<Country>;
    const attractions = connection.model(Attraction.name, AttractionSchema) as unknown as Model<Attraction>;
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    bookings = connection.model(FlightBooking.name, FlightBookingSchema) as unknown as Model<FlightBooking>;
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());
    const currency = { getCurrency: async () => 'EGP' } as unknown as PlatformCurrencyService;
    service = new FlightSearchService(new AirportReferenceService(airports, cities, countries), currency, flights, clock);
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), airlines.deleteMany({}), bookings.deleteMany({})]);
    currentTime = NOW;
    egyptAir = await airline('MS');
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function airline(code: string, status = ProviderStatus.Active): Promise<Types.ObjectId> {
    return (await airlines.create({ name: `${code} Air`, code, status, logo: { assetId: 'a', url: `http://x/${code}.png` } }))._id;
  }

  let counter = 0;
  /** A flight leaving `from` at `departure` (UTC) and arriving 5 hours later. */
  async function flight(from: string, to: string, departure: string, overrides: Partial<{
    status: FlightStatus; airlineId: Types.ObjectId; totalSeats: number; durationHours: number;
  }> = {}) {
    const departureTime = new Date(departure);
    return flights.create({
      flightNumber: `MS${++counter}`,
      airlineId: overrides.airlineId ?? egyptAir,
      departureAirport: from,
      arrivalAirport: to,
      departureTime,
      arrivalTime: new Date(departureTime.getTime() + (overrides.durationHours ?? 5) * 3_600_000),
      departureLocalDate: departure.slice(0, 10),
      status: overrides.status ?? FlightStatus.Scheduled,
      cabins: [{
        type: CabinType.Economy, totalSeats: overrides.totalSeats ?? 10, bookedSeats: 0, heldSeats: 0,
        price: 50000, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23,
      }],
    });
  }

  function query(overrides: Partial<SearchFlightsQueryDto> = {}): SearchFlightsQueryDto {
    return Object.assign(new SearchFlightsQueryDto(), {
      tripType: TripType.RoundTrip,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureDate: '2030-12-05',
      returnDate: '2030-12-10',
      passengers: 2,
      ...overrides,
    });
  }

  const roundTrip = (overrides: Partial<SearchFlightsQueryDto> = {}) =>
    service.find(query(overrides)) as Promise<RoundTripSearchResponseDto>;
  const ids = (page: { items: { flightId: string }[] }) => page.items.map((item) => item.flightId);

  async function fieldErrors(overrides: Partial<SearchFlightsQueryDto>) {
    const error = await service.find(query(overrides)).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BadRequestException);
    return ((error as BadRequestException).getResponse() as { errors: { field: string; messages: string[] }[] }).errors;
  }

  describe('results', () => {
    it('returns outbound options on the outbound route/date and return options on the reverse route/date, associated in one response', async () => {
      const outbound = await flight('CAI', 'LHR', '2030-12-05T10:00:00.000Z');
      const inbound = await flight('LHR', 'CAI', '2030-12-10T09:00:00.000Z');
      await flight('LHR', 'CAI', '2030-12-05T20:00:00.000Z'); // reverse route, outbound date
      await flight('CAI', 'LHR', '2030-12-10T12:00:00.000Z'); // outbound route, return date
      await flight('CAI', 'CDG', '2030-12-05T11:00:00.000Z'); // other destination

      const result = await roundTrip();

      expect(result).toMatchObject({
        tripType: TripType.RoundTrip,
        criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', returnDate: '2030-12-10', passengers: 2 },
        compatibility: { rule: ROUND_TRIP_COMPATIBILITY_RULE, description: expect.stringContaining('later than') },
        outbound: { total: 1, page: 1, limit: 10, totalPages: 1 },
        return: { total: 1, page: 1, limit: 10, totalPages: 1 },
      });
      expect(ids(result.outbound)).toEqual([outbound.id]);
      expect(ids(result.return)).toEqual([inbound.id]);
      expect(result.outbound.items[0]).toMatchObject({ departureAirport: 'CAI', arrivalAirport: 'LHR', departureLocalTime: '2030-12-05T12:00' });
      expect(result.return.items[0]).toMatchObject({ departureAirport: 'LHR', arrivalAirport: 'CAI', departureLocalTime: '2030-12-10T09:00' });
    });

    it('exposes the flight and cabin identifiers the booking contract needs on every option, and no booking data', async () => {
      const outbound = await flight('CAI', 'LHR', '2030-12-05T10:00:00.000Z');
      const inbound = await flight('LHR', 'CAI', '2030-12-10T09:00:00.000Z');
      const userId = new Types.ObjectId();
      await bookings.create({
        userId, flightId: outbound._id, cabinId: outbound.cabins[0]._id, seats: 1, status: FlightBookingStatus.Confirmed,
        passengers: [{ firstName: 'Test', lastName: 'Passenger', email: 'passenger@example.com', extraBags: 0 }],
        totalAmount: { value: 50000, currency: 'EGP' },
        totalAmount: { value: 50000, currency: 'EGP' }, ...WITH_PASSENGER,
      });

      const result = await roundTrip();

      expect(result.outbound.items[0]).toMatchObject({ flightId: outbound.id, cabins: [{ cabinId: outbound.cabins[0]._id.toString(), type: CabinType.Economy, currency: 'EGP' }] });
      expect(result.return.items[0]).toMatchObject({ flightId: inbound.id, cabins: [{ cabinId: inbound.cabins[0]._id.toString(), type: CabinType.Economy, currency: 'EGP' }] });
      const json = JSON.stringify(result);
      expect(json).not.toContain(userId.toString());
      for (const key of ['userId', '"passengers":[', 'bookedSeats', 'heldSeats', 'firstName', 'email']) expect(json).not.toContain(key);
    });

    it('applies the FLT-11 exclusions to both segments: Cancelled, departed, deactivated airline, too few seats', async () => {
      const deactivated = await airline('EK', ProviderStatus.Deactivated);
      for (const [from, to, day] of [['CAI', 'LHR', '2030-12-05'], ['LHR', 'CAI', '2030-12-10']]) {
        await flight(from, to, `${day}T08:00:00.000Z`, { status: FlightStatus.Cancelled });
        await flight(from, to, `${day}T08:30:00.000Z`, { status: FlightStatus.Departed });
        await flight(from, to, `${day}T09:00:00.000Z`, { airlineId: deactivated });
        await flight(from, to, `${day}T09:30:00.000Z`, { totalSeats: 1 }); // 2 passengers requested
      }
      const outbound = await flight('CAI', 'LHR', '2030-12-05T10:00:00.000Z', { totalSeats: 2 }); // exactly enough
      const inbound = await flight('LHR', 'CAI', '2030-12-10T10:00:00.000Z');

      const result = await roundTrip();

      expect(ids(result.outbound)).toEqual([outbound.id]);
      expect(ids(result.return)).toEqual([inbound.id]);
    });

    it('excludes flights that already departed today on either segment (time-aware filter, no job needed)', async () => {
      await flight('CAI', 'LHR', '2030-12-01T08:00:00.000Z'); // earlier today, still stored Scheduled
      const later = await flight('CAI', 'LHR', '2030-12-01T12:00:00.000Z');
      await flight('LHR', 'CAI', '2030-12-01T09:00:00.000Z'); // departed, same day
      const inbound = await flight('LHR', 'CAI', '2030-12-01T20:00:00.000Z');

      const result = await roundTrip({ departureDate: '2030-12-01', returnDate: '2030-12-01' });

      expect(ids(result.outbound)).toEqual([later.id]);
      expect(ids(result.return)).toEqual([inbound.id]);
    });

    it('works without any booking records or payment workflow', async () => {
      await flight('CAI', 'LHR', '2030-12-05T10:00:00.000Z');
      await flight('LHR', 'CAI', '2030-12-10T09:00:00.000Z');
      expect(await bookings.countDocuments()).toBe(0);
      await expect(roundTrip()).resolves.toMatchObject({ outbound: { total: 1 }, return: { total: 1 } });
    });
  });

  describe('pairing rule: the return departs after the outbound arrives', () => {
    it('allows a same-day return only when it departs after the outbound arrival, and drops options without a partner', async () => {
      const early = await flight('CAI', 'LHR', '2030-12-05T06:00:00.000Z'); // arrives 11:00Z
      const late = await flight('CAI', 'LHR', '2030-12-05T15:00:00.000Z'); // arrives 20:00Z: no return after it
      await flight('LHR', 'CAI', '2030-12-05T10:00:00.000Z'); // departs before any arrival
      await flight('LHR', 'CAI', '2030-12-05T11:00:00.000Z'); // departs exactly at the earliest arrival: not after
      const afterEarly = await flight('LHR', 'CAI', '2030-12-05T12:00:00.000Z');

      const result = await roundTrip({ returnDate: '2030-12-05' });

      expect(ids(result.outbound)).toEqual([early.id]);
      expect(ids(result.return)).toEqual([afterEarly.id]);
      expect(result.outbound.total).toBe(1);
      expect(result.return.total).toBe(1);
      expect(ids(result.outbound)).not.toContain(late.id);
      // Every listed pair satisfies the shared rule the booking workflow rechecks.
      for (const out of result.outbound.items) {
        expect(result.return.items.some((ret) =>
          isRoundTripCompatible({ arrivalTime: new Date(out.arrivalTime) }, { departureTime: new Date(ret.departureTime) }))).toBe(true);
      }
    });

    it('returns both segments empty, in the same shape, when no return departs after any outbound arrival', async () => {
      await flight('CAI', 'LHR', '2030-12-05T15:00:00.000Z'); // arrives 20:00Z
      await flight('LHR', 'CAI', '2030-12-05T19:00:00.000Z');

      const result = await roundTrip({ returnDate: '2030-12-05' });

      expect(result.outbound).toEqual({ items: [], total: 0, page: 1, limit: 10, totalPages: 0 });
      expect(result.return).toEqual({ items: [], total: 0, page: 1, limit: 10, totalPages: 0 });
    });

    it('applies the rule before pagination, so totals and pages only count combinable options', async () => {
      const outbound = [];
      for (let hour = 1; hour <= 3; hour++) outbound.push(await flight('CAI', 'LHR', `2030-12-05T0${hour}:00:00.000Z`));
      await flight('CAI', 'LHR', '2030-12-05T20:00:00.000Z'); // arrives 6 Dec 01:00Z: after every return
      const returns = [];
      for (let hour = 10; hour <= 13; hour++) returns.push(await flight('LHR', 'CAI', `2030-12-05T${hour}:00:00.000Z`));

      const first = await roundTrip({ returnDate: '2030-12-05', limit: 2, returnLimit: 3 });
      const second = await roundTrip({ returnDate: '2030-12-05', page: 2, limit: 2, returnPage: 2, returnLimit: 3 });

      expect(first.outbound).toMatchObject({ total: 3, page: 1, limit: 2, totalPages: 2 });
      expect(first.return).toMatchObject({ total: 4, page: 1, limit: 3, totalPages: 2 });
      expect([...ids(first.outbound), ...ids(second.outbound)]).toEqual(outbound.map((entry) => entry.id));
      expect([...ids(first.return), ...ids(second.return)]).toEqual(returns.map((entry) => entry.id));
    });

    it('runs the two segment searches once each (in parallel) when no option needs to be dropped', async () => {
      await flight('CAI', 'LHR', '2030-12-05T10:00:00.000Z');
      await flight('LHR', 'CAI', '2030-12-10T09:00:00.000Z');
      const aggregate = jest.spyOn(flights, 'aggregate');
      try {
        await roundTrip();
        expect(aggregate).toHaveBeenCalledTimes(2);
      } finally {
        aggregate.mockRestore();
      }
    });
  });

  describe('empty results', () => {
    it.each([
      ['no outbound options', [['LHR', 'CAI', '2030-12-10T09:00:00.000Z']]],
      ['no return options', [['CAI', 'LHR', '2030-12-05T10:00:00.000Z']]],
      ['no options at all', []],
    ])('returns both segments empty with the full shape when there are %s', async (_label, seeds) => {
      for (const [from, to, departure] of seeds) await flight(from, to, departure);
      const result = await roundTrip();
      expect(result).toEqual({
        tripType: TripType.RoundTrip,
        criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', returnDate: '2030-12-10', passengers: 2 },
        filters: { minPrice: null, maxPrice: null, sort: null, order: null },
        compatibility: { rule: ROUND_TRIP_COMPATIBILITY_RULE, description: expect.any(String) },
        outbound: { items: [], total: 0, page: 1, limit: 10, totalPages: 0 },
        return: { items: [], total: 0, page: 1, limit: 10, totalPages: 0 },
      });
    });
  });

  describe('local dates', () => {
    it("interprets returnDate in the destination airport's time zone, including a UTC date that differs", async () => {
      // Outbound JFK (UTC-5) -> HND, return HND (UTC+9) -> JFK on 10 December Tokyo time.
      await flight('JFK', 'HND', '2030-12-05T15:00:00.000Z', { durationHours: 14 });
      const tokyoEarly = await flight('HND', 'JFK', '2030-12-09T16:00:00.000Z'); // 10 Dec 01:00 in Tokyo, 9 Dec in UTC
      await flight('HND', 'JFK', '2030-12-10T16:00:00.000Z'); // 11 Dec 01:00 in Tokyo

      const result = await roundTrip({ departureAirport: 'JFK', arrivalAirport: 'HND', returnDate: '2030-12-10' });

      expect(ids(result.return)).toEqual([tokyoEarly.id]);
      expect(result.return.items[0]).toMatchObject({ departureTime: '2030-12-09T16:00:00.000Z', departureLocalTime: '2030-12-10T01:00' });
    });

    it('rejects a returnDate before today at the destination airport even if it is not before departureDate', async () => {
      currentTime = new Date('2030-12-01T20:00:00.000Z'); // 1 Dec 15:00 in New York, 2 Dec 05:00 in Tokyo
      await expect(fieldErrors({ departureAirport: 'JFK', arrivalAirport: 'HND', departureDate: '2030-12-01', returnDate: '2030-12-01' }))
        .resolves.toEqual([{ field: 'returnDate', messages: ['returnDate cannot be before today at HND (Asia/Tokyo)'] }]);
    });
  });

  describe('validation', () => {
    it('rejects a returnDate earlier than departureDate', async () => {
      await expect(fieldErrors({ returnDate: '2030-12-04' }))
        .resolves.toEqual([{ field: 'returnDate', messages: ['returnDate cannot be earlier than departureDate'] }]);
    });

    it('accepts a returnDate on the same day as departureDate', async () => {
      await expect(roundTrip({ returnDate: '2030-12-05' })).resolves.toMatchObject({ tripType: TripType.RoundTrip });
    });

    it('rejects a round trip without returnDate', async () => {
      await expect(fieldErrors({ returnDate: undefined }))
        .resolves.toEqual([{ field: 'returnDate', messages: ['returnDate is required when tripType is round-trip'] }]);
    });

    it('rejects round-trip parameters on a one-way search', async () => {
      await expect(fieldErrors({ tripType: TripType.OneWay, returnPage: 2, returnLimit: 5 })).resolves.toEqual([
        { field: 'returnDate', messages: ['returnDate is only allowed when tripType is round-trip'] },
        { field: 'returnPage', messages: ['returnPage is only allowed when tripType is round-trip'] },
        { field: 'returnLimit', messages: ['returnLimit is only allowed when tripType is round-trip'] },
      ]);
    });

    it('reuses the FLT-11 route and date validation and reports every invalid field at once', async () => {
      await expect(fieldErrors({ arrivalAirport: 'cai', returnDate: '2030-02-30', departureDate: '2030-01-30' })).resolves.toEqual([
        { field: 'arrivalAirport', messages: ['arrivalAirport must be different from departureAirport'] },
        { field: 'departureDate', messages: ['departureDate cannot be before today at CAI (Africa/Cairo)'] },
        { field: 'returnDate', messages: ['returnDate is not a valid calendar date'] },
      ]);
      await expect(fieldErrors({ departureAirport: 'XXX' })).resolves.toEqual([
        { field: 'departureAirport', messages: ['departureAirport must be an airport IATA code from the predefined airport list'] },
      ]);
    });
  });

  it('isRoundTripCompatible compares UTC instants strictly', () => {
    const outbound = { arrivalTime: new Date('2030-12-05T15:00:00.000Z') };
    expect(isRoundTripCompatible(outbound, { departureTime: new Date('2030-12-05T15:00:00.001Z') })).toBe(true);
    expect(isRoundTripCompatible(outbound, { departureTime: new Date('2030-12-05T17:00:00+02:00') })).toBe(false);
    expect(isRoundTripCompatible(outbound, { departureTime: new Date('2030-12-05T14:59:59.999Z') })).toBe(false);
  });
});
