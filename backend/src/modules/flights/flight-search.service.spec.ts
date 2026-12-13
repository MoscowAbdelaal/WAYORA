import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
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
import { SearchFlightsQueryDto } from './dto/search-flights-query.dto';
import { FlightSearchService } from './flight-search.service';
import { FlightStatus } from './flight-status';
import { Flight, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

/** Fixed clock: 2030-12-01 12:00 in Cairo (UTC+2), 19:00 in Tokyo, 05:00 in New York. */
const NOW = new Date('2030-12-01T10:00:00.000Z');

describe('FlightSearchService (FLT-11)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let bookings: Model<FlightBooking>;
  let service: FlightSearchService;
  let egyptAir: Types.ObjectId;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-flight-search-test' }).asPromise();
    const airports = connection.model(Airport.name, AirportSchema) as unknown as Model<Airport>;
    const cities = connection.model(City.name, CitySchema) as unknown as Model<City>;
    const countries = connection.model(Country.name, CountrySchema) as unknown as Model<Country>;
    const attractions = connection.model(Attraction.name, AttractionSchema) as unknown as Model<Attraction>;
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    bookings = connection.model(FlightBooking.name, FlightBookingSchema) as unknown as Model<FlightBooking>;
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());
    service = new FlightSearchService(new AirportReferenceService(airports, cities, countries), platformCurrency, flights);
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), airlines.deleteMany({}), bookings.deleteMany({})]);
    egyptAir = await airline('MS');
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function airline(code: string, status: ProviderStatus = ProviderStatus.Active): Promise<Types.ObjectId> {
    return (await airlines.create({ name: `${code} Air`, code, status, logo: { assetId: 'a', url: `http://x/${code}.png` } }))._id;
  }

  function cabin(type: CabinType, totalSeats = 10, bookedSeats = 0, heldSeats = 0) {
    return { type, totalSeats, bookedSeats, heldSeats, price: 50000, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 };
  }

  let flightCounter = 0;
  async function flight(overrides: Partial<{
    departureAirport: string;
    arrivalAirport: string;
    departureTime: string;
    status: FlightStatus;
    airlineId: Types.ObjectId;
    cabins: ReturnType<typeof cabin>[];
  }> = {}) {
    const departureTime = new Date(overrides.departureTime ?? '2030-12-05T10:00:00.000Z');
    const created = await flights.create({
      flightNumber: `MS${++flightCounter}`,
      airlineId: overrides.airlineId ?? egyptAir,
      departureAirport: overrides.departureAirport ?? 'CAI',
      arrivalAirport: overrides.arrivalAirport ?? 'LHR',
      departureTime,
      arrivalTime: new Date(departureTime.getTime() + 5 * 3_600_000),
      departureLocalDate: departureTime.toISOString().slice(0, 10),
      status: overrides.status ?? FlightStatus.Scheduled,
      cabins: overrides.cabins ?? [cabin(CabinType.Economy)],
    });
    return created;
  }

  function query(overrides: Partial<SearchFlightsQueryDto> = {}): SearchFlightsQueryDto {
    return Object.assign(new SearchFlightsQueryDto(), {
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureDate: '2030-12-05',
      passengers: 1,
      ...overrides,
    });
  }

  const search = (overrides: Partial<SearchFlightsQueryDto> = {}) => service.search(query(overrides), NOW);
  const ids = async (overrides: Partial<SearchFlightsQueryDto> = {}) => (await search(overrides)).items.map((item) => item.flightId);

  async function fieldErrors(overrides: Partial<SearchFlightsQueryDto>) {
    const error = await search(overrides).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BadRequestException);
    return ((error as BadRequestException).getResponse() as { errors: { field: string; messages: string[] }[] }).errors;
  }

  describe('result content', () => {
    it('returns the flight, airline, local times and cabins needed to choose a flight and cabin', async () => {
      const created = await flight({ departureTime: '2030-12-05T10:00:00.000Z', cabins: [cabin(CabinType.Business), cabin(CabinType.Economy)] });

      const result = await search();

      expect(result).toEqual({
        currency: 'EGP', items: [expect.any(Object)], total: 1, page: 1, limit: 10, totalPages: 1,
        criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 1 },
        filters: { minPrice: null, maxPrice: null, sort: null, order: null, cabinType: null },
      });
      expect(result.items[0]).toEqual({
        flightId: created.id,
        flightNumber: created.flightNumber,
        airline: { id: egyptAir.toString(), name: 'MS Air', code: 'MS', logoUrl: 'http://x/MS.png' },
        departureAirport: 'CAI',
        arrivalAirport: 'LHR',
        departureTime: '2030-12-05T10:00:00.000Z',
        arrivalTime: '2030-12-05T15:00:00.000Z',
        departureLocalTime: '2030-12-05T12:00', // Africa/Cairo, UTC+2
        arrivalLocalTime: '2030-12-05T15:00', // Europe/London, GMT
        schedule: { departure: { utc: '2030-12-05T10:00:00Z', local: '2030-12-05T12:00:00+02:00', timeZone: 'Africa/Cairo' }, arrival: { utc: '2030-12-05T15:00:00Z', local: '2030-12-05T15:00:00+00:00', timeZone: 'Europe/London' }, durationMinutes: 300 },
        cabins: [
          // Canonical cabin order, with the cabin IDs the FLT-22 hold step takes.
          { cabinId: created.cabins[1]._id.toString(), type: CabinType.Economy, price: 50000, currency: 'EGP', availableSeats: 10, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
          { cabinId: created.cabins[0]._id.toString(), type: CabinType.Business, price: 50000, currency: 'EGP', availableSeats: 10, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
        ],
      });
    });

    it('never exposes booking records, passenger owners or raw inventory counters', async () => {
      const created = await flight({ cabins: [cabin(CabinType.Economy, 10, 2, 1)] });
      const userId = new Types.ObjectId();
      const booking = await bookings.create({
        userId, flightId: created._id, cabinId: created.cabins[0]._id, seats: 1, status: FlightBookingStatus.PendingPayment,
        passengers: [{ firstName: 'Test', lastName: 'Passenger', email: 'passenger@example.com', extraBags: 0 }],
        totalAmount: { value: 50000, currency: 'EGP' }, holdExpiresAt: new Date(NOW.getTime() - 60_000),
      });

      const json = JSON.stringify(await search());

      expect(json).not.toContain(userId.toString());
      expect(json).not.toContain(booking.id);
      for (const key of ['userId', 'bookingId', 'bookedSeats', 'heldSeats', 'totalSeats', 'expiredHolds']) {
        expect(json).not.toContain(`"${key}"`);
      }
      // criteria.passengers is the requested count; passenger records would be an array.
      expect(json).not.toContain('"passengers":[');
    });

    it('returns 200-shaped empty results when nothing matches', async () => {
      await flight({ arrivalAirport: 'DXB' });
      await expect(search()).resolves.toEqual({
        currency: 'EGP', items: [], total: 0, page: 1, limit: 10, totalPages: 0,
        criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 1 },
        filters: { minPrice: null, maxPrice: null, sort: null, order: null, cabinType: null },
      });
    });

    it('fails closed when a stored cabin currency differs from the platform currency', async () => {
      await flight();
      (platformCurrency.getCurrency as jest.Mock).mockResolvedValueOnce('USD');
      await expect(search()).rejects.toThrow(ServiceUnavailableException);
    });
  });

  describe('filtering', () => {
    it('returns only Scheduled flights (bookableFlightFilter)', async () => {
      const scheduled = await flight();
      await flight({ status: FlightStatus.Cancelled });
      await flight({ status: FlightStatus.Departed });
      await expect(ids()).resolves.toEqual([scheduled.id]);
    });

    it('excludes flights of deactivated airlines and treats legacy airlines without a status as active', async () => {
      const active = await flight();
      await flight({ airlineId: await airline('EK', ProviderStatus.Deactivated) });
      const legacyAirline = await airline('BA');
      await airlines.collection.updateOne({ _id: legacyAirline }, { $unset: { status: '' } });
      const legacy = await flight({ airlineId: legacyAirline, departureTime: '2030-12-05T11:00:00.000Z' });

      await expect(ids()).resolves.toEqual([active.id, legacy.id]);
    });

    it('matches the requested departure and arrival airports only (codes are normalized)', async () => {
      const match = await flight();
      await flight({ departureAirport: 'LHR', arrivalAirport: 'CAI' });
      await flight({ arrivalAirport: 'CDG' });
      await expect(ids({ departureAirport: ' cai ', arrivalAirport: 'lhr' })).resolves.toEqual([match.id]);
    });

    it('sorts by departure time and paginates with GEN-05 metadata', async () => {
      // Inserted latest-first, so the expected order comes from sorting rather than insertion.
      const created = [];
      for (let hour = 12; hour >= 1; hour--) {
        created.push(await flight({ departureTime: `2030-12-05T${String(hour).padStart(2, '0')}:00:00.000Z` }));
      }
      const ordered = created.reverse().map((entry) => entry.id);

      const first = await search({ page: 1, limit: 10 });
      const second = await search({ page: 2, limit: 10 });

      expect(first).toMatchObject({ total: 12, page: 1, limit: 10, totalPages: 2 });
      expect(second).toMatchObject({ total: 12, page: 2, limit: 10, totalPages: 2 });
      expect([...first.items, ...second.items].map((item) => item.flightId)).toEqual(ordered);
    });
  });

  describe('departure airport local date', () => {
    it("uses the departure airport's time zone, including a flight whose UTC date differs from its local date", async () => {
      // HND is UTC+9: 2030-12-01T16:00Z is 01:00 on 2 December in Tokyo.
      const earlyTokyo = await flight({ departureAirport: 'HND', arrivalAirport: 'JFK', departureTime: '2030-12-01T16:00:00.000Z' });
      await flight({ departureAirport: 'HND', arrivalAirport: 'JFK', departureTime: '2030-12-02T16:00:00.000Z' }); // 3 Dec local

      const result = await search({ departureAirport: 'HND', arrivalAirport: 'JFK', departureDate: '2030-12-02' });

      expect(result.items.map((item) => item.flightId)).toEqual([earlyTokyo.id]);
      expect(result.items[0]).toMatchObject({ departureTime: '2030-12-01T16:00:00.000Z', departureLocalTime: '2030-12-02T01:00' });
    });

    it('includes flights from local 00:00 to 23:59 and excludes those just outside the local day', async () => {
      // JFK is UTC-5 in December: local 2030-12-05 is [05:00Z on 5 Dec, 05:00Z on 6 Dec).
      const route = { departureAirport: 'JFK', arrivalAirport: 'LHR' };
      await flight({ ...route, departureTime: '2030-12-05T04:59:00.000Z' }); // 4 Dec 23:59 local
      const midnight = await flight({ ...route, departureTime: '2030-12-05T05:00:00.000Z' }); // 5 Dec 00:00 local
      const lateNight = await flight({ ...route, departureTime: '2030-12-06T04:59:00.000Z' }); // 5 Dec 23:59 local
      await flight({ ...route, departureTime: '2030-12-06T05:00:00.000Z' }); // 6 Dec 00:00 local

      await expect(ids({ ...route, departureDate: '2030-12-05' })).resolves.toEqual([midnight.id, lateNight.id]);
    });

    it('excludes flights that have already departed today, including one departing exactly now', async () => {
      await flight({ departureTime: '2030-12-01T08:00:00.000Z' }); // 10:00 Cairo, earlier today
      await flight({ departureTime: NOW.toISOString() });
      const later = await flight({ departureTime: '2030-12-01T10:01:00.000Z' });

      await expect(ids({ departureDate: '2030-12-01' })).resolves.toEqual([later.id]);
    });

    it("rejects dates before today at the departure airport, judged in that airport's time zone", async () => {
      const lateNow = new Date('2030-12-01T20:00:00.000Z'); // 2 Dec 05:00 Tokyo, 1 Dec 15:00 New York
      const tokyo = await service.search(query({ departureAirport: 'HND', arrivalAirport: 'JFK', departureDate: '2030-12-01' }), lateNow)
        .catch((caught: unknown) => caught);
      expect(tokyo).toBeInstanceOf(BadRequestException);
      expect(((tokyo as BadRequestException).getResponse() as { errors: unknown[] }).errors).toEqual([
        { field: 'departureDate', messages: ['departureDate cannot be before today at HND (Asia/Tokyo)'] },
      ]);

      await expect(
        service.search(query({ departureAirport: 'JFK', arrivalAirport: 'HND', departureDate: '2030-12-01' }), lateNow),
      ).resolves.toMatchObject({ items: [] });
    });
  });

  describe('seat availability (total - booked - active held)', () => {
    it('subtracts booked and held seats, and includes a flight with exactly enough seats', async () => {
      await flight({ cabins: [cabin(CabinType.Economy, 10, 4, 3)] });

      const exact = await search({ passengers: 3 });

      expect(exact.items).toHaveLength(1);
      expect(exact.items[0].cabins[0].availableSeats).toBe(3);
      await expect(search({ passengers: 4 })).resolves.toMatchObject({ items: [], total: 0 });
    });

    it('does not count expired, not-yet-released holds or closed bookings, but counts active holds', async () => {
      const created = await flight({ cabins: [cabin(CabinType.Economy, 10, 2, 5), cabin(CabinType.Business, 10, 0, 2)] });
      const [economy, business] = created.cabins.map((entry) => entry._id);
      const hold = (cabinId: Types.ObjectId, seats: number, holdExpiresAt: Date, status = FlightBookingStatus.PendingPayment) =>
        bookings.create({
          userId: new Types.ObjectId(), flightId: created._id, cabinId, seats, status,
          passengers: Array.from({ length: seats }, (_, index) => ({
            firstName: `Test${index + 1}`, lastName: 'Passenger', email: `passenger${index + 1}@example.com`, extraBags: 0,
          })),
          totalAmount: { value: 50000 * seats, currency: 'EGP' }, holdExpiresAt,
        });
      // Economy heldSeats = 5: 3 still counted by an expired hold FLT-22 has not released yet, 2 by an active hold.
      await hold(economy, 3, new Date(NOW.getTime() - 1));
      await hold(economy, 2, new Date(NOW.getTime() + 5 * 60_000));
      // Already-closed bookings are not in heldSeats and must not change anything.
      await hold(economy, 4, new Date(NOW.getTime() - 60_000), FlightBookingStatus.Expired);
      // A booking on another flight must not leak into this one.
      await bookings.create({
        userId: new Types.ObjectId(), flightId: new Types.ObjectId(), cabinId: business, seats: 2,
        passengers: [1, 2].map((index) => ({
          firstName: `Test${index}`, lastName: 'Passenger', email: `passenger${index}@example.com`, extraBags: 0,
        })),
        status: FlightBookingStatus.PendingPayment, totalAmount: { value: 1, currency: 'EGP' }, holdExpiresAt: new Date(0),
      });

      const [result] = (await search()).items;

      expect(result.cabins.map((entry) => [entry.type, entry.availableSeats])).toEqual([
        [CabinType.Economy, 6], // 10 - 2 booked - 2 active held
        [CabinType.Business, 8], // 10 - 0 booked - 2 held
      ]);
    });

    it('lists only the cabins that can seat every passenger and excludes flights with none', async () => {
      await flight({ cabins: [cabin(CabinType.Economy, 10, 8, 0), cabin(CabinType.First, 4, 0, 0)] });
      await flight({ departureTime: '2030-12-05T12:00:00.000Z', cabins: [cabin(CabinType.Economy, 10, 9, 0)] });

      const result = await search({ passengers: 3 });

      expect(result.total).toBe(1);
      expect(result.items[0].cabins.map((entry) => entry.type)).toEqual([CabinType.First]);
    });
  });

  describe('validation', () => {
    it('rejects identical airports', async () => {
      await expect(fieldErrors({ departureAirport: 'CAI', arrivalAirport: 'cai' })).resolves.toEqual([
        { field: 'arrivalAirport', messages: ['arrivalAirport must be different from departureAirport'] },
      ]);
    });

    it('rejects airports outside the seeded list with field-level errors for each', async () => {
      await expect(fieldErrors({ departureAirport: 'XXX', arrivalAirport: 'YYY' })).resolves.toEqual([
        { field: 'departureAirport', messages: ['departureAirport must be an airport IATA code from the predefined airport list'] },
        { field: 'arrivalAirport', messages: ['arrivalAirport must be an airport IATA code from the predefined airport list'] },
      ]);
    });

    it('rejects a well-formed but non-existent calendar date', async () => {
      await expect(fieldErrors({ departureDate: '2031-02-30' })).resolves.toEqual([
        { field: 'departureDate', messages: ['departureDate is not a valid calendar date'] },
      ]);
    });

    it('rejects a date before today at the departure airport', async () => {
      await expect(fieldErrors({ departureDate: '2030-11-30' })).resolves.toEqual([
        { field: 'departureDate', messages: ['departureDate cannot be before today at CAI (Africa/Cairo)'] },
      ]);
    });
  });

  it('declares the route/status/departure-time search index', async () => {
    await flights.createIndexes();
    const indexes = await flights.collection.indexes();
    expect(indexes.map((index) => index.key)).toContainEqual({ departureAirport: 1, arrivalAirport: 1, status: 1, departureTime: 1 });
  });
});

const platformCurrency = { getCurrency: jest.fn(async () => 'EGP') } as unknown as PlatformCurrencyService;
