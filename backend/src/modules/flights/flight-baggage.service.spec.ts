import { ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { loadReferenceDatasets, seedReferenceData } from '../../database/seeds/reference-data.seeder';
import { AirlineBaggagePolicyService } from '../airlines/airline-baggage-policy.service';
import { ExtraBaggageRuleSource } from '../airlines/dto/baggage-policy-response.dto';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { AirportReferenceService } from './airport-reference.service';
import { CabinType } from './cabin-type';
import { FlightBaggageService } from './flight-baggage.service';
import { FlightStatus } from './flight-status';
import { FlightsService } from './flights.service';
import { Flight, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

describe('Extra baggage pricing and limits (FLT-08)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let users: Model<User>;
  let airlines: Model<Airline>;
  let currency: PlatformCurrencyService;
  let defaults: AirlineBaggagePolicyService;
  let baggage: FlightBaggageService;
  let egyptAir: Types.ObjectId;
  let moderator: AuthenticatedUser;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-baggage-test' }).asPromise();
    const model = <T>(name: string, schema: mongoose.Schema) => connection.model(name, schema) as unknown as Model<T>;
    flights = model<Flight>(Flight.name, FlightSchema);
    users = model<User>(User.name, UserSchema);
    airlines = model<Airline>(Airline.name, AirlineSchema);
    const airports = model<Airport>(Airport.name, AirportSchema);
    const cities = model<City>(City.name, CitySchema);
    const countries = model<Country>(Country.name, CountrySchema);
    const attractions = model<Attraction>(Attraction.name, AttractionSchema);
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());

    currency = new PlatformCurrencyService({ get: () => 'EGP' } as unknown as ConfigService, countries);
    const flightsService = new FlightsService(new AirportReferenceService(airports, cities, countries), flights, users, airlines);
    defaults = new AirlineBaggagePolicyService(new ResourceAccessPolicy(), currency, airlines, users);
    baggage = new FlightBaggageService(flightsService, currency, flights, airlines);
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), users.deleteMany({}), airlines.deleteMany({})]);
    egyptAir = await airline('MS');
    moderator = await account(UserRole.AirlineModerator, egyptAir);
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function airline(code: string, status = ProviderStatus.Active) {
    return (await airlines.create({ name: `${code} Air`, code, status, logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
  }

  async function account(role: UserRole, assignedProviderId: Types.ObjectId | null = null): Promise<AuthenticatedUser> {
    const user = await users.create({
      name: role, email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash', role,
      termsAndPrivacyConsent: true, assignedProviderId,
    });
    return { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false };
  }

  async function flight(overrides: Partial<Flight> = {}) {
    const created = await flights.create({
      flightNumber: 'MS985', airlineId: egyptAir, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-01T12:30:00Z'), arrivalTime: new Date('2030-12-01T18:45:00Z'),
      departureLocalDate: '2030-12-01', status: FlightStatus.Scheduled,
      cabins: [
        { type: CabinType.Economy, totalSeats: 100, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
        { type: CabinType.Business, totalSeats: 20, price: 250000, currency: 'EGP', freeBaggageAllowance: 2, maxBaggageWeightKg: 32 },
      ],
      ...overrides,
    });
    return { id: created.id, economy: created.cabins[0]._id.toString(), business: created.cabins[1]?._id.toString() };
  }

  describe('airline default (PUT /api/airlines/:id/baggage-policy)', () => {
    it('lets the moderator set the default with a server-assigned platform currency', async () => {
      await expect(defaults.setDefault(moderator, egyptAir.toString(), { extraBagPrice: 15000, maxExtraBagsPerPassenger: 2 }))
        .resolves.toEqual({ airlineId: egyptAir.toString(), configured: true, extraBagPrice: 15000, currency: 'EGP', maxExtraBagsPerPassenger: 2 });
      expect((await airlines.findById(egyptAir).lean())!.baggagePolicy).toEqual({ extraBagPrice: 15000, currency: 'EGP', maxExtraBagsPerPassenger: 2 });
    });

    it('accepts and returns a maximum of zero (no extra bags)', async () => {
      await expect(defaults.setDefault(moderator, egyptAir.toString(), { extraBagPrice: 15000, maxExtraBagsPerPassenger: 0 }))
        .resolves.toMatchObject({ maxExtraBagsPerPassenger: 0 });
    });

    it('replaces the whole policy on each PUT', async () => {
      await defaults.setDefault(moderator, egyptAir.toString(), { extraBagPrice: 15000, maxExtraBagsPerPassenger: 2 });
      await defaults.setDefault(moderator, egyptAir.toString(), { extraBagPrice: 9000, maxExtraBagsPerPassenger: 1 });
      await expect(defaults.getDefault(egyptAir.toString()))
        .resolves.toMatchObject({ configured: true, extraBagPrice: 9000, maxExtraBagsPerPassenger: 1 });
    });

    it('reports an unconfigured default', async () => {
      await expect(defaults.getDefault(egyptAir.toString())).resolves.toEqual({
        airlineId: egyptAir.toString(), configured: false, extraBagPrice: null, currency: null, maxExtraBagsPerPassenger: null,
      });
    });

    it("forbids another airline's moderator, unassigned moderators, administrators, and deactivated airlines", async () => {
      const emirates = await airline('EK');
      const input = { extraBagPrice: 15000, maxExtraBagsPerPassenger: 2 };
      await expect(defaults.setDefault(await account(UserRole.AirlineModerator, emirates), egyptAir.toString(), input))
        .rejects.toThrow('Airline moderators can edit only their own airline profile');
      await expect(defaults.setDefault(await account(UserRole.AirlineModerator), egyptAir.toString(), input))
        .rejects.toBeInstanceOf(ForbiddenException);
      await expect(defaults.setDefault(await account(UserRole.Administrator, egyptAir), egyptAir.toString(), input))
        .rejects.toBeInstanceOf(ForbiddenException);
      const suspended = await airline('SV', ProviderStatus.Deactivated);
      await expect(defaults.setDefault(await account(UserRole.AirlineModerator, suspended), suspended.toString(), input))
        .rejects.toThrow('Your airline has been deactivated and cannot configure baggage rules');
      expect((await airlines.findById(egyptAir).lean())!.baggagePolicy).toBeNull();
    });

    it('returns 404 for a missing or malformed airline', async () => {
      const missing = new Types.ObjectId();
      const assigned = await account(UserRole.AirlineModerator, missing);
      await expect(defaults.setDefault(assigned, missing.toString(), { extraBagPrice: 1, maxExtraBagsPerPassenger: 0 }))
        .rejects.toBeInstanceOf(NotFoundException);
      await expect(defaults.getDefault('not-an-id')).rejects.toBeInstanceOf(NotFoundException);
      await expect(defaults.getDefault(new Types.ObjectId().toString())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('fails closed when a stored policy was saved under another platform currency (PAY-04)', async () => {
      await airlines.updateOne({ _id: egyptAir }, { $set: { baggagePolicy: { extraBagPrice: 10, currency: 'USD', maxExtraBagsPerPassenger: 1 } } });
      await expect(defaults.getDefault(egyptAir.toString())).rejects.toBeInstanceOf(ServiceUnavailableException);
    });
  });

  describe('per-cabin override (PUT/DELETE /api/flights/:id/cabins/:cabinId/baggage-policy)', () => {
    it('overrides the default for one cabin only, and DELETE restores the default', async () => {
      const target = await flight();
      await defaults.setDefault(moderator, egyptAir.toString(), { extraBagPrice: 15000, maxExtraBagsPerPassenger: 2 });

      await expect(baggage.setCabinOverride(moderator, target.id, target.business!, { extraBagPrice: 5000, maxExtraBagsPerPassenger: 4 }))
        .resolves.toEqual({
          flightId: target.id, cabinId: target.business, source: ExtraBaggageRuleSource.Cabin,
          extraBagPrice: 5000, currency: 'EGP', maxExtraBagsPerPassenger: 4, maxWeightPerBagKg: 32,
        });
      await expect(baggage.getExtraBaggageRules(target.id, target.economy))
        .resolves.toMatchObject({ source: ExtraBaggageRuleSource.Airline, extraBagPrice: 15000, maxExtraBagsPerPassenger: 2, maxWeightPerBagKg: 23 });

      await expect(baggage.clearCabinOverride(moderator, target.id, target.business!))
        .resolves.toMatchObject({ source: ExtraBaggageRuleSource.Airline, extraBagPrice: 15000, maxExtraBagsPerPassenger: 2, maxWeightPerBagKg: 32 });
      expect((await flights.findById(target.id).lean())!.cabins[1].extraBaggage).toBeNull();
    });

    it('allows a cabin override of zero extra bags even when the airline allows some', async () => {
      const target = await flight();
      await defaults.setDefault(moderator, egyptAir.toString(), { extraBagPrice: 15000, maxExtraBagsPerPassenger: 2 });
      await expect(baggage.setCabinOverride(moderator, target.id, target.economy, { extraBagPrice: 15000, maxExtraBagsPerPassenger: 0 }))
        .resolves.toMatchObject({ source: ExtraBaggageRuleSource.Cabin, maxExtraBagsPerPassenger: 0 });
    });

    it("forbids another airline's flight, unassigned moderators, and deactivated airlines", async () => {
      const emirates = await airline('EK');
      const ekFlight = await flight({ airlineId: emirates, flightNumber: 'EK1' });
      const input = { extraBagPrice: 1, maxExtraBagsPerPassenger: 1 };
      await expect(baggage.setCabinOverride(moderator, ekFlight.id, ekFlight.economy, input))
        .rejects.toThrow("You can only configure baggage rules for your own airline's flights");
      await expect(baggage.clearCabinOverride(moderator, ekFlight.id, ekFlight.economy)).rejects.toBeInstanceOf(ForbiddenException);
      await expect(baggage.setCabinOverride(await account(UserRole.AirlineModerator), ekFlight.id, ekFlight.economy, input))
        .rejects.toBeInstanceOf(ForbiddenException);
      const suspended = await airline('SV', ProviderStatus.Deactivated);
      const svFlight = await flight({ airlineId: suspended, flightNumber: 'SV1' });
      await expect(baggage.setCabinOverride(await account(UserRole.AirlineModerator, suspended), svFlight.id, svFlight.economy, input))
        .rejects.toThrow('Your airline has been deactivated and cannot configure baggage rules');
    });

    it('returns 404 for a missing flight or cabin and 409 for a non-Scheduled flight', async () => {
      const target = await flight();
      const input = { extraBagPrice: 1, maxExtraBagsPerPassenger: 1 };
      await expect(baggage.setCabinOverride(moderator, new Types.ObjectId().toString(), target.economy, input)).rejects.toThrow('Flight not found');
      await expect(baggage.setCabinOverride(moderator, target.id, new Types.ObjectId().toString(), input)).rejects.toThrow('Cabin not found');
      await expect(baggage.clearCabinOverride(moderator, target.id, 'bad-id')).rejects.toThrow('Cabin not found');
      const cancelled = await flight({ flightNumber: 'MS7', status: FlightStatus.Cancelled });
      await expect(baggage.setCabinOverride(moderator, cancelled.id, cancelled.economy, input)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('getExtraBaggageRules (for the booking workflow)', () => {
    it('returns the airline default with the cabin weight', async () => {
      const target = await flight();
      await defaults.setDefault(moderator, egyptAir.toString(), { extraBagPrice: 15000, maxExtraBagsPerPassenger: 2 });
      await expect(baggage.getExtraBaggageRules(target.id, target.economy)).resolves.toEqual({
        flightId: target.id, cabinId: target.economy, source: ExtraBaggageRuleSource.Airline,
        extraBagPrice: 15000, currency: 'EGP', maxExtraBagsPerPassenger: 2, maxWeightPerBagKg: 23,
      });
    });

    it('allows no extra bags when neither the airline nor the cabin has a policy', async () => {
      const target = await flight();
      await expect(baggage.getExtraBaggageRules(target.id, target.economy)).resolves.toEqual({
        flightId: target.id, cabinId: target.economy, source: ExtraBaggageRuleSource.None,
        extraBagPrice: null, currency: null, maxExtraBagsPerPassenger: 0, maxWeightPerBagKg: 23,
      });
    });

    it("follows changes to the cabin's maximum weight per bag (no separate extra-bag weight is stored)", async () => {
      const target = await flight();
      await defaults.setDefault(moderator, egyptAir.toString(), { extraBagPrice: 15000, maxExtraBagsPerPassenger: 2 });
      await baggage.setCabinOverride(moderator, target.id, target.business!, { extraBagPrice: 5000, maxExtraBagsPerPassenger: 4 });
      await flights.updateOne({ _id: target.id }, { $set: { 'cabins.0.maxBaggageWeightKg': 20, 'cabins.1.maxBaggageWeightKg': 30 } });

      await expect(baggage.getExtraBaggageRules(target.id, target.economy)).resolves.toMatchObject({ source: 'airline', maxWeightPerBagKg: 20 });
      await expect(baggage.getExtraBaggageRules(target.id, target.business!)).resolves.toMatchObject({ source: 'cabin', maxWeightPerBagKg: 30 });
      const stored = (await flights.findById(target.id).lean())!;
      expect(Object.keys(stored.cabins[1].extraBaggage!).sort()).toEqual(['currency', 'extraBagPrice', 'maxExtraBagsPerPassenger']);
    });

    it('returns 404 for a missing flight or cabin', async () => {
      const target = await flight();
      await expect(baggage.getExtraBaggageRules(new Types.ObjectId().toString(), target.economy)).rejects.toThrow('Flight not found');
      await expect(baggage.getExtraBaggageRules(target.id, new Types.ObjectId().toString())).rejects.toThrow('Cabin not found');
    });
  });
});
