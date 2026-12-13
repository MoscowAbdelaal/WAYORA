import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { loadReferenceDatasets, seedReferenceData } from '../../database/seeds/reference-data.seeder';
import { AirlineCancellationPolicyService } from '../airlines/airline-cancellation-policy.service';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { AirportReferenceService } from './airport-reference.service';
import { FlightCancellationPolicyService } from './flight-cancellation-policy.service';
import { FlightStatus } from './flight-status';
import { Flight, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

const policy = {
  tiers: [
    { daysBeforeDeparture: 7, refundPercentage: 25 },
    { daysBeforeDeparture: 30, refundPercentage: 100 },
    { daysBeforeDeparture: 14, refundPercentage: 50 },
  ],
};

describe('Cancellation policy (FLT-09)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let users: Model<User>;
  let airlines: Model<Airline>;
  let policies: AirlineCancellationPolicyService;
  let forFlights: FlightCancellationPolicyService;
  let egyptAir: Types.ObjectId;
  let moderator: AuthenticatedUser;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-cancel-policy-test' }).asPromise();
    const model = <T>(name: string, schema: mongoose.Schema) => connection.model(name, schema) as unknown as Model<T>;
    flights = model<Flight>(Flight.name, FlightSchema);
    users = model<User>(User.name, UserSchema);
    airlines = model<Airline>(Airline.name, AirlineSchema);
    const airports = model<Airport>(Airport.name, AirportSchema);
    const cities = model<City>(City.name, CitySchema);
    const countries = model<Country>(Country.name, CountrySchema);
    const attractions = model<Attraction>(Attraction.name, AttractionSchema);
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());
    policies = new AirlineCancellationPolicyService(new ResourceAccessPolicy(), airlines, users);
    forFlights = new FlightCancellationPolicyService(new AirportReferenceService(airports, cities, countries), flights, airlines);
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

  /** MS985 CAI -> LHR departing 2030-12-31 12:00 Cairo time (10:00Z). */
  async function flight(airlineId = egyptAir) {
    return (await flights.create({
      flightNumber: 'MS985', airlineId, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-31T10:00:00Z'), arrivalTime: new Date('2030-12-31T16:00:00Z'),
      departureLocalDate: '2030-12-31', status: FlightStatus.Scheduled, cabins: [],
    })).id;
  }

  describe('saving a policy', () => {
    it('saves a valid policy sorted by threshold with version 1, then version 2', async () => {
      const first = await policies.setPolicy(moderator, egyptAir.toString(), policy);
      expect(first).toEqual({
        airlineId: egyptAir.toString(),
        configured: true,
        version: 1,
        tiers: [
          { daysBeforeDeparture: 7, refundPercentage: 25 },
          { daysBeforeDeparture: 14, refundPercentage: 50 },
          { daysBeforeDeparture: 30, refundPercentage: 100 },
        ],
        updatedAt: expect.any(String),
      });
      const second = await policies.setPolicy(moderator, egyptAir.toString(), { tiers: [{ daysBeforeDeparture: 0, refundPercentage: 12.5 }] });
      expect(second).toMatchObject({ version: 2, tiers: [{ daysBeforeDeparture: 0, refundPercentage: 12.5 }] });
      await expect(policies.getPolicy(egyptAir.toString())).resolves.toEqual(second);
    });

    it('accepts 0% and 100%, and an empty policy', async () => {
      await expect(policies.setPolicy(moderator, egyptAir.toString(), {
        tiers: [{ daysBeforeDeparture: 0, refundPercentage: 0 }, { daysBeforeDeparture: 60, refundPercentage: 100 }],
      })).resolves.toMatchObject({ tiers: [{ refundPercentage: 0 }, { refundPercentage: 100 }] });
      await expect(policies.setPolicy(moderator, egyptAir.toString(), { tiers: [] }))
        .resolves.toMatchObject({ configured: true, tiers: [] });
    });

    it('rejects duplicate thresholds per tier and saves nothing', async () => {
      const attempt = policies.setPolicy(moderator, egyptAir.toString(), {
        tiers: [
          { daysBeforeDeparture: 14, refundPercentage: 50 },
          { daysBeforeDeparture: 7, refundPercentage: 25 },
          { daysBeforeDeparture: 14, refundPercentage: 60 },
        ],
      });
      await expect(attempt).rejects.toBeInstanceOf(BadRequestException);
      await expect(attempt).rejects.toMatchObject({
        response: { errors: [{ field: 'tiers.2.daysBeforeDeparture', messages: ['daysBeforeDeparture 14 duplicates tiers.0; thresholds must be unique'] }] },
      });
      expect((await airlines.findById(egyptAir).lean())!.cancellationPolicy).toBeNull();
    });

    it('reports an unconfigured policy', async () => {
      await expect(policies.getPolicy(egyptAir.toString())).resolves.toEqual({
        airlineId: egyptAir.toString(), configured: false, version: 0, tiers: [], updatedAt: null,
      });
    });

    it("forbids another airline's moderator, unassigned moderators, administrators, and deactivated airlines", async () => {
      const emirates = await airline('EK');
      await expect(policies.setPolicy(await account(UserRole.AirlineModerator, emirates), egyptAir.toString(), policy))
        .rejects.toThrow('Airline moderators can edit only their own airline profile');
      await expect(policies.setPolicy(await account(UserRole.AirlineModerator), egyptAir.toString(), policy))
        .rejects.toBeInstanceOf(ForbiddenException);
      await expect(policies.setPolicy(await account(UserRole.Administrator, egyptAir), egyptAir.toString(), policy))
        .rejects.toBeInstanceOf(ForbiddenException);
      const suspended = await airline('SV', ProviderStatus.Deactivated);
      await expect(policies.setPolicy(await account(UserRole.AirlineModerator, suspended), suspended.toString(), policy))
        .rejects.toThrow('Your airline has been deactivated and cannot configure cancellation policies');
      expect((await airlines.findById(egyptAir).lean())!.cancellationPolicy).toBeNull();
    });

    it('returns 404 for a missing or malformed airline', async () => {
      const missing = new Types.ObjectId();
      await expect(policies.setPolicy(await account(UserRole.AirlineModerator, missing), missing.toString(), policy))
        .rejects.toBeInstanceOf(NotFoundException);
      await expect(policies.getPolicy('not-an-id')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('lets only one of two concurrent saves claim the next version', async () => {
      await policies.setPolicy(moderator, egyptAir.toString(), policy);
      const results = await Promise.allSettled([
        policies.setPolicy(moderator, egyptAir.toString(), { tiers: [{ daysBeforeDeparture: 1, refundPercentage: 10 }] }),
        policies.setPolicy(moderator, egyptAir.toString(), { tiers: [{ daysBeforeDeparture: 2, refundPercentage: 20 }] }),
      ]);
      const versions = results.filter((result) => result.status === 'fulfilled').map((result) => (result as PromiseFulfilledResult<{ version: number }>).value.version);
      expect(versions.every((version) => version === 2)).toBe(true);
      expect((await airlines.findById(egyptAir).lean())!.cancellationPolicy!.version).toBe(2);
    });
  });

  describe('downstream access (flight details, PAY-02 snapshot, FLT-26 evaluation)', () => {
    it("returns the flight's applicable policy with its departure time zone", async () => {
      const flightId = await flight();
      await policies.setPolicy(moderator, egyptAir.toString(), policy);
      await expect(forFlights.getPolicyForFlight(flightId)).resolves.toMatchObject({
        flightId,
        departureTime: '2030-12-31T10:00:00.000Z',
        departureAirport: 'CAI',
        departureTimeZone: 'Africa/Cairo',
        policy: { configured: true, version: 1, tiers: [{ daysBeforeDeparture: 7 }, { daysBeforeDeparture: 14 }, { daysBeforeDeparture: 30 }] },
      });
    });

    it('evaluates a cancellation against the stored snapshot, not a later policy', async () => {
      const flightId = await flight();
      await policies.setPolicy(moderator, egyptAir.toString(), policy);
      const accepted = await forFlights.snapshotForFlight(flightId, new Date('2030-11-01T00:00:00Z'));
      expect(accepted).toMatchObject({ airlineId: egyptAir.toString(), version: 1 });

      // The airline later removes every refund tier.
      await policies.setPolicy(moderator, egyptAir.toString(), { tiers: [] });

      const cancelledAt = new Date('2030-12-17T08:00:00Z'); // 14 calendar days before 31 Dec in Cairo
      await expect(forFlights.evaluateForFlight(flightId, accepted, cancelledAt)).resolves.toEqual({
        refundPercentage: 50,
        daysRemaining: 14,
        appliedTier: { daysBeforeDeparture: 14, refundPercentage: 50 },
        beforeDeparture: true,
        policyVersion: 1,
      });
      const current = await forFlights.snapshotForFlight(flightId);
      await expect(forFlights.evaluateForFlight(flightId, current, cancelledAt)).resolves.toMatchObject({ refundPercentage: 0, policyVersion: 2 });
    });

    it('gives a 0% snapshot (version 0) when the airline has no policy', async () => {
      const flightId = await flight();
      const snapshot = await forFlights.snapshotForFlight(flightId);
      expect(snapshot).toMatchObject({ version: 0, tiers: [] });
      await expect(forFlights.evaluateForFlight(flightId, snapshot, new Date('2030-01-01T00:00:00Z')))
        .resolves.toMatchObject({ refundPercentage: 0, beforeDeparture: true });
    });

    it("rejects a snapshot from another airline and returns 404 for unknown flights", async () => {
      const flightId = await flight();
      const foreign = { airlineId: new Types.ObjectId().toString(), version: 1, tiers: [], capturedAt: new Date() };
      await expect(forFlights.evaluateForFlight(flightId, foreign)).rejects.toBeInstanceOf(BadRequestException);
      await expect(forFlights.getPolicyForFlight(new Types.ObjectId().toString())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('uses the paid booking policy for a replacement flight only when explicitly allowed', async () => {
      const originalFlightId = await flight();
      await policies.setPolicy(moderator, egyptAir.toString(), policy);
      const accepted = await forFlights.snapshotForFlight(originalFlightId);
      const replacementAirlineId = await airline('EK');
      const replacementFlightId = await flight(replacementAirlineId);

      await expect(forFlights.evaluateForFlight(replacementFlightId, accepted))
        .rejects.toBeInstanceOf(BadRequestException);
      await expect(forFlights.evaluateForFlight(
        replacementFlightId,
        accepted,
        new Date('2030-12-17T08:00:00Z'),
        undefined,
        { allowPriorFlightPolicy: true },
      )).resolves.toMatchObject({
        refundPercentage: 50,
        daysRemaining: 14,
        policyVersion: 1,
        beforeDeparture: true,
      });
    });

    it('does not modify anything when evaluating', async () => {
      const flightId = await flight();
      await policies.setPolicy(moderator, egyptAir.toString(), policy);
      const before = await airlines.findById(egyptAir).lean();
      await forFlights.evaluateForFlight(flightId, await forFlights.snapshotForFlight(flightId), new Date('2030-12-01T00:00:00Z'));
      expect(await airlines.findById(egyptAir).lean()).toEqual(before);
    });
  });
});
