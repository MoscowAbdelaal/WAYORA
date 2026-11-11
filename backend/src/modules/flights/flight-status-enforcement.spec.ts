import { ConflictException } from '@nestjs/common';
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
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { AirportReferenceService } from './airport-reference.service';
import { CabinType } from './cabin-type';
import { SearchFlightsQueryDto } from './dto/search-flights-query.dto';
import { FlightBaggageService } from './flight-baggage.service';
import type { FlightCancellationHandler } from './flight-booking-integration';
import { FlightCabinsService } from './flight-cabins.service';
import { FlightCancellationService } from './flight-cancellation.service';
import type { FlightClock } from './flight-clock';
import { FlightDepartureJob } from './flight-departure.job';
import { FlightEditingService } from './flight-editing.service';
import { FlightInventoryService } from './flight-inventory.service';
import { FlightSearchService } from './flight-search.service';
import { FlightStatus } from './flight-status';
import { FlightsService, toFlightResponse } from './flights.service';
import { Flight, FlightDocument, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

/** 12:00 in Cairo (UTC+2) on 5 December 2030. */
const DEPARTURE = new Date('2030-12-05T10:00:00.000Z');
const ONE_HOUR_BEFORE = new Date('2030-12-05T09:00:00.000Z');

describe('Flight status lifecycle enforcement (FLT-30)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let users: Model<User>;
  let airlines: Model<Airline>;
  let currentTime: Date;
  const clock: FlightClock = { now: () => currentTime };

  let flightsService: FlightsService;
  let editing: FlightEditingService;
  let cabins: FlightCabinsService;
  let baggage: FlightBaggageService;
  let cancellation: FlightCancellationService;
  let inventory: FlightInventoryService;
  let search: FlightSearchService;
  let job: FlightDepartureJob;
  let airlineId: Types.ObjectId;
  let moderator: AuthenticatedUser;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-flight-status-test' }).asPromise();
    const airports = connection.model(Airport.name, AirportSchema) as unknown as Model<Airport>;
    const cities = connection.model(City.name, CitySchema) as unknown as Model<City>;
    const countries = connection.model(Country.name, CountrySchema) as unknown as Model<Country>;
    const attractions = connection.model(Attraction.name, AttractionSchema) as unknown as Model<Attraction>;
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());

    const airportService = new AirportReferenceService(airports, cities, countries);
    const currency = {
      getCurrency: async () => 'EGP',
      assertConfigured: async () => undefined,
    } as unknown as PlatformCurrencyService;
    // Never reached by a rejected cancellation, which must fail before the transaction starts.
    const handler: FlightCancellationHandler = {
      handleFlightCancelled: () => Promise.reject(new Error('cancellation should have been rejected')),
    };
    flightsService = new FlightsService(airportService, flights, users, airlines, clock);
    editing = new FlightEditingService(flightsService, airportService, undefined, undefined, flights, clock);
    cabins = new FlightCabinsService(flightsService, currency, flights, undefined, clock);
    baggage = new FlightBaggageService(flightsService, currency, flights, airlines, clock);
    cancellation = new FlightCancellationService(flightsService, airportService, undefined, handler, flights, connection, clock);
    inventory = new FlightInventoryService(flights, clock);
    search = new FlightSearchService(airportService, currency, flights, clock);
    job = new FlightDepartureJob(flights, clock);
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), users.deleteMany({}), airlines.deleteMany({})]);
    currentTime = ONE_HOUR_BEFORE;
    airlineId = (await airlines.create({ name: 'EgyptAir', code: 'MS', status: ProviderStatus.Active, logo: { assetId: 'a', url: 'http://x/ms.png' } }))._id;
    const user = await users.create({
      name: 'Moderator', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash',
      role: UserRole.AirlineModerator, termsAndPrivacyConsent: true, assignedProviderId: airlineId,
    });
    moderator = { id: user.id, name: user.name, email: user.email, role: UserRole.AirlineModerator, mustChangePassword: false };
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  let counter = 0;
  async function flight(status = FlightStatus.Scheduled, departureTime = DEPARTURE): Promise<FlightDocument> {
    return flights.create({
      flightNumber: `MS${++counter}`,
      airlineId,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime,
      arrivalTime: new Date(departureTime.getTime() + 5 * 3_600_000),
      departureLocalDate: '2030-12-05',
      status,
      cabins: [{
        type: CabinType.Economy, totalSeats: 10, bookedSeats: 0, heldSeats: 2, price: 50000, currency: 'EGP',
        freeBaggageAllowance: 1, maxBaggageWeightKg: 23,
      }],
    });
  }

  const query = () => Object.assign(new SearchFlightsQueryDto(), {
    departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 1,
  });

  describe('a Scheduled flight one moment before departure', () => {
    beforeEach(() => {
      currentTime = new Date(DEPARTURE.getTime() - 1);
    });

    it('is searchable, editable, bookable and cancellable', async () => {
      const target = await flight();
      const cabinId = target.cabins[0]._id.toString();

      await expect(search.search(query())).resolves.toMatchObject({ total: 1 });
      await expect(editing.updateSchedule(moderator, target.id, { arrivalTime: '2030-12-05T16:00' }))
        .resolves.toMatchObject({ flight: { status: FlightStatus.Scheduled } });
      await expect(cabins.updateCabin(moderator, target.id, cabinId, { price: 60000 })).resolves.toBeDefined();
      await expect(baggage.setCabinOverride(moderator, target.id, cabinId, { extraBagPrice: 100, maxExtraBagsPerPassenger: 1 }))
        .resolves.toBeDefined();
      await expect(inventory.reserveSeats(target.id, cabinId, 1)).resolves.toBeUndefined();
      await expect(inventory.confirmHeldSeats(target.id, cabinId, 1)).resolves.toBeUndefined();
      // Cancellation passes every status check and reaches its transaction (which needs a replica set; the
      // full successful path is covered by flight-cancellation.service.spec.ts).
      await expect(cancellation.cancel(moderator, target.id)).rejects.not.toThrow(/Only Scheduled flights can be cancelled/);
    });
  });

  describe.each([
    ['Cancelled', FlightStatus.Cancelled, ONE_HOUR_BEFORE, FlightStatus.Cancelled],
    ['Departed', FlightStatus.Departed, ONE_HOUR_BEFORE, FlightStatus.Departed],
    ['overdue Scheduled (departure instant reached, job not run)', FlightStatus.Scheduled, DEPARTURE, FlightStatus.Departed],
    ['overdue Scheduled (an hour late, job not run)', FlightStatus.Scheduled, new Date('2030-12-05T11:00:00.000Z'), FlightStatus.Departed],
  ])('a %s flight', (_label, stored, now, effective) => {
    let target: FlightDocument;
    let cabinId: string;

    beforeEach(async () => {
      target = await flight(stored);
      cabinId = target.cabins[0]._id.toString();
      currentTime = now;
    });

    it('is excluded from search', async () => {
      await expect(search.search(query())).resolves.toMatchObject({ items: [], total: 0 });
    });

    it('cannot be edited: schedule, cabin seats/prices, new cabins, or baggage rules', async () => {
      await expect(editing.updateSchedule(moderator, target.id, { arrivalTime: '2030-12-05T16:00' }))
        .rejects.toThrow(`Only Scheduled flights can be edited; this flight is ${effective}`);
      await expect(cabins.updateCabin(moderator, target.id, cabinId, { totalSeats: 20 }))
        .rejects.toThrow(`Only Scheduled flights can be edited; this flight is ${effective}`);
      await expect(cabins.addCabins(moderator, target.id, {
        cabins: [{ type: CabinType.Business, totalSeats: 4, price: 90000, freeBaggageAllowance: 2, maxBaggageWeightKg: 32 }],
      })).rejects.toThrow(`Cabins can only be configured for Scheduled flights; this flight is ${effective}`);
      await expect(baggage.setCabinOverride(moderator, target.id, cabinId, { extraBagPrice: 100, maxExtraBagsPerPassenger: 1 }))
        .rejects.toThrow(`Only Scheduled flights can be edited; this flight is ${effective}`);
      await expect(baggage.clearCabinOverride(moderator, target.id, cabinId)).rejects.toThrow(ConflictException);

      const stored = (await flights.findById(target.id).lean())!;
      expect(stored.arrivalTime).toEqual(target.arrivalTime);
      expect(stored.cabins).toHaveLength(1);
      expect(stored.cabins[0]).toMatchObject({ totalSeats: 10, extraBaggage: null });
    });

    it('cannot take holds or confirmations', async () => {
      await expect(inventory.reserveSeats(target.id, cabinId, 1)).rejects.toThrow(`This flight is ${effective} and cannot be booked`);
      await expect(inventory.confirmHeldSeats(target.id, cabinId, 1)).rejects.toThrow(`This flight is ${effective} and cannot be booked`);
      expect((await flights.findById(target.id).lean())!.cabins[0]).toMatchObject({ bookedSeats: 0, heldSeats: 2 });
    });

    it('cannot be cancelled (no transition out of Cancelled/Departed; overdue flights have departed)', async () => {
      await expect(cancellation.cancel(moderator, target.id)).rejects.toThrow(`Only Scheduled flights can be cancelled; this flight is ${effective}`);
      expect((await flights.findById(target.id).lean())!.status).toBe(stored);
    });

    it('reports its effective status in flight responses', async () => {
      expect(toFlightResponse(target, 'Africa/Cairo', 'Europe/London', now).status).toBe(effective);
    });
  });

  describe('departure job', () => {
    it('marks only overdue Scheduled flights Departed, with departedAt, and leaves every other flight unchanged', async () => {
      const overdue = await flight(FlightStatus.Scheduled, new Date('2030-12-05T08:00:00.000Z'));
      const exactlyNow = await flight(FlightStatus.Scheduled, DEPARTURE);
      const future = await flight(FlightStatus.Scheduled, new Date(DEPARTURE.getTime() + 1));
      const cancelledOverdue = await flight(FlightStatus.Cancelled, new Date('2030-12-05T08:00:00.000Z'));
      const alreadyDeparted = await flight(FlightStatus.Departed, new Date('2030-12-05T07:00:00.000Z'));
      currentTime = DEPARTURE;

      await expect(job.markDepartedFlights()).resolves.toBe(2);

      const byId = new Map((await flights.find().lean()).map((entry) => [entry._id.toString(), entry]));
      expect(byId.get(overdue.id)).toMatchObject({ status: FlightStatus.Departed, departedAt: DEPARTURE });
      expect(byId.get(exactlyNow.id)).toMatchObject({ status: FlightStatus.Departed, departedAt: DEPARTURE });
      expect(byId.get(future.id)).toMatchObject({ status: FlightStatus.Scheduled, departedAt: null });
      expect(byId.get(cancelledOverdue.id)).toMatchObject({ status: FlightStatus.Cancelled, departedAt: null });
      expect(byId.get(alreadyDeparted.id)).toMatchObject({ status: FlightStatus.Departed, departedAt: null });
    });

    it('is safe to run repeatedly: later runs change nothing and keep the original departedAt', async () => {
      const overdue = await flight(FlightStatus.Scheduled, new Date('2030-12-05T08:00:00.000Z'));
      currentTime = DEPARTURE;
      await expect(job.markDepartedFlights()).resolves.toBe(1);

      currentTime = new Date('2030-12-05T10:01:00.000Z');
      await expect(job.markDepartedFlights()).resolves.toBe(0);
      await expect(Promise.all([job.markDepartedFlights(), job.markDepartedFlights()])).resolves.toEqual([0, 0]);

      expect((await flights.findById(overdue.id).lean())).toMatchObject({ status: FlightStatus.Departed, departedAt: DEPARTURE });
    });

    it('does not throw from the scheduled run when the database fails', async () => {
      const failing = new FlightDepartureJob({ updateMany: () => Promise.reject(new Error('down')) } as unknown as Model<Flight>, clock);
      await expect(failing.run()).resolves.toBeUndefined();
    });

    it('stored data then matches the effective status everywhere', async () => {
      const target = await flight();
      currentTime = DEPARTURE;
      await job.markDepartedFlights();
      const stored = (await flights.findById(target.id))!;
      expect(stored.status).toBe(FlightStatus.Departed);
      expect(toFlightResponse(stored, 'Africa/Cairo', 'Europe/London', currentTime).status).toBe(FlightStatus.Departed);
      await expect(search.search(query())).resolves.toMatchObject({ total: 0 });
    });
  });

  describe('status values', () => {
    it('rejects values outside Scheduled, Cancelled and Departed', async () => {
      await expect(flight('Delayed' as FlightStatus)).rejects.toThrow(/status.*is not a valid enum value/);
      await expect(flight(null as unknown as FlightStatus)).rejects.toThrow(/status.*required/i);
      const target = await flight();
      await expect(flights.updateOne({ _id: target._id }, { $set: { status: 'Boarding' } }, { runValidators: true }))
        .rejects.toThrow(/not a valid enum value/);
    });

    it('creates new flights as Scheduled', async () => {
      const created = await flightsService.create(moderator, {
        flightNumber: 'MS985', departureAirport: 'CAI', arrivalAirport: 'LHR',
        departureTime: '2030-12-10T14:30', arrivalTime: '2030-12-10T18:45',
      });
      expect(created.status).toBe(FlightStatus.Scheduled);
      expect((await flights.findById(created.id).lean())).toMatchObject({ status: FlightStatus.Scheduled, departedAt: null });
    });
  });
});
