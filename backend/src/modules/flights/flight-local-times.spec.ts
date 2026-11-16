import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { loadReferenceDatasets, seedReferenceData, validateReferenceDatasets } from '../../database/seeds/reference-data.seeder';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { FlightBookingSummaryService } from '../flight-bookings/flight-booking-summary.service';
import { AirportReferenceService } from './airport-reference.service';
import type { FlightSchedule } from './airport-time';
import { AirportTimeZoneCheck } from './airport-time-zone.check';
import { CabinType } from './cabin-type';
import { SearchFlightsQueryDto } from './dto/search-flights-query.dto';
import { FlightCancellationPolicyService } from './flight-cancellation-policy.service';
import type { FlightClock } from './flight-clock';
import { FlightDetailsService } from './flight-details.service';
import { FlightEditingService } from './flight-editing.service';
import { FlightSearchService } from './flight-search.service';
import { FlightsService } from './flights.service';
import { Flight, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

const NOW = new Date('2030-01-01T00:00:00.000Z');

/**
 * GEN-06 end to end through the services: flights are created from airport-local input (FLT-03), then the same
 * `schedule` must come back from creation, search (FLT-11) and details (FLT-17), with the right local times at
 * each airport and a duration taken from the instants.
 */
describe('airport-local flight times in responses (GEN-06)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let airports: Model<Airport>;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let users: Model<User>;
  let flightsService: FlightsService;
  let editing: FlightEditingService;
  let search: FlightSearchService;
  let details: FlightDetailsService;
  let summary: FlightBookingSummaryService;
  let check: AirportTimeZoneCheck;
  let moderator: AuthenticatedUser;
  let logError: jest.SpyInstance;
  const clock: FlightClock = { now: () => NOW };
  const currency = { getCurrency: async () => 'EGP' } as unknown as PlatformCurrencyService;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-local-times-test' }).asPromise();
    airports = connection.model(Airport.name, AirportSchema) as unknown as Model<Airport>;
    const cities = connection.model(City.name, CitySchema) as unknown as Model<City>;
    const countries = connection.model(Country.name, CountrySchema) as unknown as Model<Country>;
    const attractions = connection.model(Attraction.name, AttractionSchema) as unknown as Model<Attraction>;
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());
    await flights.createIndexes();

    const airportService = new AirportReferenceService(airports, cities, countries);
    flightsService = new FlightsService(airportService, flights, users, airlines, clock);
    editing = new FlightEditingService(flightsService, airportService, undefined, undefined, flights, clock);
    search = new FlightSearchService(airportService, currency, flights, clock);
    details = new FlightDetailsService(airportService, new FlightCancellationPolicyService(airportService, flights, airlines), currency, flights, clock);
    summary = new FlightBookingSummaryService(currency, flights, airlines, clock, airports);
    check = new AirportTimeZoneCheck(airports);
  });

  beforeEach(async () => {
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    await Promise.all([flights.deleteMany({}), airlines.deleteMany({}), users.deleteMany({})]);
    await airports.updateOne({ iata_code: 'LHR' }, { $set: { time_zone: 'Europe/London' } });
    const airlineId = (await airlines.create({ name: 'EgyptAir', code: 'MS', status: ProviderStatus.Active, logo: { assetId: 'a', url: 'http://x/ms.png' } }))._id;
    const user = await users.create({
      name: 'Mod', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash', role: UserRole.AirlineModerator,
      termsAndPrivacyConsent: true, assignedProviderId: airlineId,
    });
    moderator = { id: user.id, name: user.name, email: user.email, role: UserRole.AirlineModerator, mustChangePassword: false };
  });

  afterEach(() => logError.mockRestore());

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  let flightCounter = 0;
  /** Creates a flight through FLT-03 from airport-local input, then gives it a bookable cabin. */
  async function create(from: string, to: string, departureTime: string, arrivalTime: string) {
    flightCounter += 1;
    const created = await flightsService.create(moderator, {
      flightNumber: `MS${100 + flightCounter}`, departureAirport: from, arrivalAirport: to, departureTime, arrivalTime,
    });
    await flights.updateOne({ _id: created.id }, {
      $push: { cabins: { type: CabinType.Economy, totalSeats: 10, bookedSeats: 0, heldSeats: 0, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 } },
    });
    return created;
  }

  function searchQuery(from: string, to: string, departureDate: string): SearchFlightsQueryDto {
    return Object.assign(new SearchFlightsQueryDto(), { departureAirport: from, arrivalAirport: to, departureDate, passengers: 1 });
  }

  /** The schedule from creation, search and details: all three must be identical. */
  async function schedulesFor(created: Awaited<ReturnType<typeof create>>, departureLocalDate: string): Promise<FlightSchedule> {
    const found = await search.search(searchQuery(created.departureAirport, created.arrivalAirport, departureLocalDate), NOW);
    const viewed = await details.getPublicFlight(created.id, NOW);
    expect(found.items.map((item) => item.flightId)).toEqual([created.id]);
    expect(found.items[0].schedule).toEqual(created.schedule);
    expect(viewed.schedule).toEqual(created.schedule);
    expect(viewed.durationMinutes).toBe(created.schedule.durationMinutes);
    return created.schedule;
  }

  describe('local times and durations', () => {
    it('shows the same offset at both ends for airports in the same offset (CDG -> FRA)', async () => {
      const created = await create('CDG', 'FRA', '2030-12-05T08:00', '2030-12-05T09:15');
      expect(await schedulesFor(created, '2030-12-05')).toEqual({
        departure: { utc: '2030-12-05T07:00:00Z', local: '2030-12-05T08:00:00+01:00', timeZone: 'Europe/Paris' },
        arrival: { utc: '2030-12-05T08:15:00Z', local: '2030-12-05T09:15:00+01:00', timeZone: 'Europe/Berlin' },
        durationMinutes: 75,
      });
    });

    it('shows each airport in its own zone for a flight that crosses zones (CAI -> LHR)', async () => {
      const created = await create('CAI', 'LHR', '2030-12-05T12:00', '2030-12-05T15:15');
      expect(await schedulesFor(created, '2030-12-05')).toEqual({
        departure: { utc: '2030-12-05T10:00:00Z', local: '2030-12-05T12:00:00+02:00', timeZone: 'Africa/Cairo' },
        arrival: { utc: '2030-12-05T15:15:00Z', local: '2030-12-05T15:15:00+00:00', timeZone: 'Europe/London' },
        durationMinutes: 315,
      });
      // The legacy fields are unchanged.
      expect(created).toMatchObject({ departureLocalTime: '2030-12-05T12:00', arrivalLocalTime: '2030-12-05T15:15' });
    });

    it('handles an arrival on the next local day (JFK -> LHR overnight)', async () => {
      const created = await create('JFK', 'LHR', '2030-12-05T18:00', '2030-12-06T06:00');
      const schedule = await schedulesFor(created, '2030-12-05');
      expect(schedule.departure.local).toBe('2030-12-05T18:00:00-05:00');
      expect(schedule.arrival.local).toBe('2030-12-06T06:00:00+00:00');
      expect(schedule.durationMinutes).toBe(420);
    });

    it('accepts and shows an arrival on an earlier local date than departure, with a positive duration (HND -> JFK)', async () => {
      // 00:30 on 6 Dec in Tokyo is 15:30Z on 5 Dec; 13 hours later it is 23:30 on 5 Dec in New York.
      const created = await create('HND', 'JFK', '2030-12-06T00:30', '2030-12-05T23:30');
      const schedule = await schedulesFor(created, '2030-12-06');
      expect(schedule).toEqual({
        departure: { utc: '2030-12-05T15:30:00Z', local: '2030-12-06T00:30:00+09:00', timeZone: 'Asia/Tokyo' },
        arrival: { utc: '2030-12-06T04:30:00Z', local: '2030-12-05T23:30:00-05:00', timeZone: 'America/New_York' },
        durationMinutes: 780,
      });
    });

    it('treats a local arrival clock earlier than the departure clock as normal (HND 18:00 -> JFK 17:00)', async () => {
      const created = await create('HND', 'JFK', '2030-12-05T18:00', '2030-12-05T17:00');
      expect((await schedulesFor(created, '2030-12-05')).durationMinutes).toBe(780);
    });

    it('finds a flight by its local departure date when it differs from the UTC date (CAI 01:30 = 23:30Z the day before)', async () => {
      const created = await create('CAI', 'LHR', '2030-12-06T01:30', '2030-12-06T05:00');
      expect(created.schedule.departure.utc).toBe('2030-12-05T23:30:00Z');
      await schedulesFor(created, '2030-12-06');
      const utcDate = await search.search(searchQuery('CAI', 'LHR', '2030-12-05'), NOW);
      expect(utcDate.items).toEqual([]);
    });

    it('keeps the right offsets and duration for a flight spanning the European spring-forward (FRA -> JFK)', async () => {
      // Departs 01:30 CET, 30 minutes before Berlin moves to CEST; New York is already on EDT.
      const created = await create('FRA', 'JFK', '2030-03-31T01:30', '2030-03-31T05:30');
      expect(await schedulesFor(created, '2030-03-31')).toEqual({
        departure: { utc: '2030-03-31T00:30:00Z', local: '2030-03-31T01:30:00+01:00', timeZone: 'Europe/Berlin' },
        arrival: { utc: '2030-03-31T09:30:00Z', local: '2030-03-31T05:30:00-04:00', timeZone: 'America/New_York' },
        durationMinutes: 540,
      });
    });

    it('keeps the right offsets and duration for a flight spanning the US fall-back (LHR -> JFK)', async () => {
      const created = await create('LHR', 'JFK', '2030-11-03T05:00', '2030-11-03T08:00');
      expect(await schedulesFor(created, '2030-11-03')).toEqual({
        departure: { utc: '2030-11-03T05:00:00Z', local: '2030-11-03T05:00:00+00:00', timeZone: 'Europe/London' },
        arrival: { utc: '2030-11-03T13:00:00Z', local: '2030-11-03T08:00:00-05:00', timeZone: 'America/New_York' },
        durationMinutes: 480,
      });
    });

    it('returns the same schedule format from editing and the booking summary', async () => {
      const created = await create('CAI', 'LHR', '2030-12-05T12:00', '2030-12-05T15:15');
      const edited = await editing.updateSchedule(moderator, created.id, { arrivalTime: '2030-12-05T15:45' });
      expect(edited.flight.schedule).toEqual({
        ...created.schedule,
        arrival: { utc: '2030-12-05T15:45:00Z', local: '2030-12-05T15:45:00+00:00', timeZone: 'Europe/London' },
        durationMinutes: 345,
      });
      const cabinId = (await flights.findById(created.id).lean())!.cabins[0]._id.toString();
      const preview = await summary.createSummary({
        flightId: created.id, cabinId, passengers: [{ firstName: 'Amira', lastName: 'Hassan', email: 'a@example.com', extraBags: 0 }],
      });
      expect(preview.segments[0].flight.schedule).toEqual(edited.flight.schedule);
    });
  });

  describe('missing or invalid airport time zones', () => {
    const breakLondon = (zone: unknown) => airports.collection.updateOne({ iata_code: 'LHR' }, { $set: { time_zone: zone } });

    it('reports invalid and empty zones when seeding', async () => {
      for (const zone of ['', 'UTC', 'Not/AZone']) {
        const datasets = await loadReferenceDatasets();
        datasets.airports.find((airport) => airport.iata_code === 'LHR')!.time_zone = zone;
        expect(() => validateReferenceDatasets(datasets)).toThrow(/LHR time_zone .* is not an IANA time-zone identifier/);
      }
    });

    it('logs every seeded airport with a missing or invalid zone at startup without failing', async () => {
      await breakLondon('Not/AZone');
      await airports.collection.updateOne({ iata_code: 'CDG' }, { $unset: { time_zone: '' } });
      try {
        await expect(check.onApplicationBootstrap()).resolves.toBeUndefined();
        expect(logError).toHaveBeenCalledWith(expect.stringMatching(/2 airport\(s\) have no valid IANA time zone.*CDG \(null\).*LHR \("Not\/AZone"\)/));
      } finally {
        await airports.collection.updateOne({ iata_code: 'CDG' }, { $set: { time_zone: 'Europe/Paris' } });
      }
    });

    it('rejects creating and editing a flight with a broken airport zone (503), without changing data', async () => {
      const created = await create('CAI', 'LHR', '2030-12-05T12:00', '2030-12-05T15:15');
      await breakLondon('');
      await expect(create('CAI', 'LHR', '2030-12-06T12:00', '2030-12-06T15:15')).rejects.toThrow(ServiceUnavailableException);
      // Only the departure changes, but the arrival airport's zone is still required.
      await expect(editing.updateSchedule(moderator, created.id, { departureTime: '2030-12-05T11:00' }))
        .rejects.toThrow('Airport time zone unavailable for LHR');
      expect((await flights.findById(created.id).lean())!.departureTime.toISOString()).toBe('2030-12-05T10:00:00.000Z');
      expect(await flights.countDocuments()).toBe(1);
    });

    it('fails a single-flight read with 503 instead of a wrong local time, and keeps other routes working', async () => {
      const broken = await create('CAI', 'LHR', '2030-12-05T12:00', '2030-12-05T15:15');
      const fine = await create('CAI', 'JFK', '2030-12-05T12:00', '2030-12-05T18:00');
      await breakLondon('Mars/Phobos');

      await expect(details.getPublicFlight(broken.id, NOW)).rejects.toThrow(ServiceUnavailableException);
      await expect(search.search(searchQuery('CAI', 'LHR', '2030-12-05'), NOW)).rejects.toThrow(ServiceUnavailableException);
      const other = await search.search(searchQuery('CAI', 'JFK', '2030-12-05'), NOW);
      expect(other.items[0].schedule.arrival.local).toBe('2030-12-05T18:00:00-05:00');
      expect((await details.getPublicFlight(fine.id, NOW)).schedule.departure.timeZone).toBe('Africa/Cairo');
      expect(logError).toHaveBeenCalledWith(expect.stringContaining('LHR'));
    });

    it('nulls only the affected local fields in a booking summary, keeping UTC instants', async () => {
      const created = await create('CAI', 'LHR', '2030-12-05T12:00', '2030-12-05T15:15');
      await breakLondon('Mars/Phobos');
      const cabinId = (await flights.findById(created.id).lean())!.cabins[0]._id.toString();
      const preview = await summary.createSummary({
        flightId: created.id, cabinId, passengers: [{ firstName: 'Amira', lastName: 'Hassan', email: 'a@example.com', extraBags: 0 }],
      });
      expect(preview.segments[0].flight.schedule).toEqual({
        departure: { utc: '2030-12-05T10:00:00Z', local: '2030-12-05T12:00:00+02:00', timeZone: 'Africa/Cairo' },
        arrival: { utc: '2030-12-05T15:15:00Z', local: null, timeZone: null },
        durationMinutes: 315,
      });
    });
  });
});
