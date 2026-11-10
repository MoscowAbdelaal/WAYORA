import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { PlatformCurrencyService } from '../src/common/currency/platform-currency.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { Airport, AirportSchema } from '../src/common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../src/common/reference/attraction.schema';
import { City, CitySchema } from '../src/common/reference/city.schema';
import { Country, CountrySchema } from '../src/common/reference/country.schema';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';
import { loadReferenceDatasets, seedReferenceData } from '../src/database/seeds/reference-data.seeder';
import { AirlineBaggagePolicyController } from '../src/modules/airlines/airline-baggage-policy.controller';
import { AirlineBaggagePolicyService } from '../src/modules/airlines/airline-baggage-policy.service';
import { Airline, AirlineSchema } from '../src/modules/airlines/schemas/airline.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService, AuthenticatedUser } from '../src/modules/auth/auth-session.service';
import { User, UserRole, UserSchema } from '../src/modules/auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../src/modules/authorization/resource-access.policy';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { CabinType } from '../src/modules/flights/cabin-type';
import { FlightBaggageController } from '../src/modules/flights/flight-baggage.controller';
import { FlightBaggageService } from '../src/modules/flights/flight-baggage.service';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { FlightsService } from '../src/modules/flights/flights.service';
import { Flight, FlightSchema } from '../src/modules/flights/schemas/flight.schema';

jest.setTimeout(120_000);

const valid = { extraBagPrice: 15000, maxExtraBagsPerPassenger: 2 };

describe('Extra baggage endpoints (e2e, FLT-08)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  // Mixed model types; each use site casts to its concrete Model<T>.
  let models: Record<string, any>;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let app: INestApplication<App>;
  let sessions: Map<string, AuthenticatedUser>;
  let ms: Types.ObjectId;
  let msModerator: string;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-baggage-e2e' }).asPromise();
    models = {
      [Airport.name]: connection.model(Airport.name, AirportSchema),
      [City.name]: connection.model(City.name, CitySchema),
      [Country.name]: connection.model(Country.name, CountrySchema),
      [Attraction.name]: connection.model(Attraction.name, AttractionSchema),
      [Flight.name]: connection.model(Flight.name, FlightSchema),
      [Airline.name]: connection.model(Airline.name, AirlineSchema),
      [User.name]: connection.model(User.name, UserSchema),
    };
    flights = models[Flight.name] as Model<Flight>;
    airlines = models[Airline.name] as Model<Airline>;
    await seedReferenceData(
      { airports: models[Airport.name], cities: models[City.name], countries: models[Country.name], attractions: models[Attraction.name] },
      await loadReferenceDatasets(),
    );
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), airlines.deleteMany({}), models[User.name].deleteMany({})]);
    sessions = new Map();
    const fixture = await Test.createTestingModule({
      controllers: [AirlineBaggagePolicyController, FlightBaggageController],
      providers: [
        AirlineBaggagePolicyService,
        FlightBaggageService,
        FlightsService,
        AirportReferenceService,
        ResourceAccessPolicy,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        { provide: PlatformCurrencyService, useFactory: () => new PlatformCurrencyService({ get: () => 'EGP' } as unknown as ConfigService, models[Country.name]) },
        ...Object.entries(models).map(([name, model]) => ({ provide: getModelToken(name), useValue: model })),
        {
          provide: AuthSessionService,
          useValue: {
            authenticateAccessToken: jest.fn(async (token: string) => {
              const user = sessions.get(token);
              if (!user) throw new UnauthorizedException('Invalid or expired session');
              return user;
            }),
          },
        },
      ],
    }).compile();

    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: validationExceptionFactory,
    }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    ms = (await airlines.create({ name: 'EgyptAir', code: 'MS', logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
    msModerator = await login(UserRole.AirlineModerator, ms);
  });

  afterEach(async () => app.close());

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function login(role: UserRole, assignedProviderId?: Types.ObjectId): Promise<string> {
    const user = await models[User.name].create({
      name: role, email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash', role,
      termsAndPrivacyConsent: true, assignedProviderId: assignedProviderId ?? null,
    });
    const token = `token-${user.id}`;
    sessions.set(token, { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false });
    return `access_token=${token}`;
  }

  async function flight(overrides: Record<string, unknown> = {}) {
    const created = await flights.create({
      flightNumber: 'MS985', airlineId: ms, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-01T12:30:00Z'), arrivalTime: new Date('2030-12-01T18:45:00Z'),
      departureLocalDate: '2030-12-01', status: FlightStatus.Scheduled,
      cabins: [{ type: CabinType.Economy, totalSeats: 100, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }],
      ...overrides,
    });
    return { id: created.id, cabinId: created.cabins[0]._id.toString() };
  }

  const putDefault = (airlineId: string, body: unknown, cookie?: string) => {
    const req = request(app.getHttpServer()).put(`/api/airlines/${airlineId}/baggage-policy`);
    if (cookie) req.set('Cookie', cookie);
    return req.send(body as object);
  };
  const cabinPolicy = (method: 'put' | 'delete', flightId: string, cabinId: string, body?: unknown, cookie?: string) => {
    const req = request(app.getHttpServer())[method](`/api/flights/${flightId}/cabins/${cabinId}/baggage-policy`);
    if (cookie) req.set('Cookie', cookie);
    return body === undefined ? req : req.send(body as object);
  };

  describe('PUT /api/airlines/:id/baggage-policy', () => {
    it('sets the airline default for the assigned moderator', async () => {
      const response = await putDefault(ms.toString(), valid, msModerator).expect(200);
      expect(response.body).toEqual({ airlineId: ms.toString(), configured: true, extraBagPrice: 15000, currency: 'EGP', maxExtraBagsPerPassenger: 2 });
      await request(app.getHttpServer()).get(`/api/airlines/${ms}/baggage-policy`).expect(200, response.body);
    });

    it('accepts a maximum of zero and returns it', async () => {
      const response = await putDefault(ms.toString(), { extraBagPrice: 15000, maxExtraBagsPerPassenger: 0 }, msModerator).expect(200);
      expect(response.body.maxExtraBagsPerPassenger).toBe(0);
    });

    it.each([
      ['zero price', { ...valid, extraBagPrice: 0 }, 'extraBagPrice'],
      ['negative price', { ...valid, extraBagPrice: -100 }, 'extraBagPrice'],
      ['fractional minor-unit price', { ...valid, extraBagPrice: 150.5 }, 'extraBagPrice'],
      ['price as a string', { ...valid, extraBagPrice: '15000' }, 'extraBagPrice'],
      ['negative maximum', { ...valid, maxExtraBagsPerPassenger: -1 }, 'maxExtraBagsPerPassenger'],
      ['fractional maximum', { ...valid, maxExtraBagsPerPassenger: 1.5 }, 'maxExtraBagsPerPassenger'],
      ['maximum as a boolean', { ...valid, maxExtraBagsPerPassenger: true }, 'maxExtraBagsPerPassenger'],
      ['missing price', { maxExtraBagsPerPassenger: 2 }, 'extraBagPrice'],
      ['missing maximum', { extraBagPrice: 15000 }, 'maxExtraBagsPerPassenger'],
      ['client currency', { ...valid, currency: 'USD' }, 'currency'],
      ['separate extra-bag weight', { ...valid, maxWeightPerBagKg: 30 }, 'maxWeightPerBagKg'],
    ])('rejects %s with a field-level 400 and saves nothing', async (_case, body, field) => {
      const response = await putDefault(ms.toString(), body, msModerator).expect(400);
      expect(response.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
      expect((await airlines.findById(ms).lean())!.baggagePolicy).toBeNull();
    });

    it('rejects unauthenticated requests, other roles, and moderators of other airlines', async () => {
      await putDefault(ms.toString(), valid).expect(401);
      for (const role of [UserRole.RegisteredUser, UserRole.Administrator, UserRole.HotelModerator]) {
        await putDefault(ms.toString(), valid, await login(role, ms)).expect(403);
      }
      const ek = (await airlines.create({ name: 'Emirates', code: 'EK', logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
      await putDefault(ms.toString(), valid, await login(UserRole.AirlineModerator, ek)).expect(403);
      expect((await airlines.findById(ms).lean())!.baggagePolicy).toBeNull();
    });

    it('returns 404 for a missing airline', async () => {
      const missing = new Types.ObjectId();
      await putDefault(missing.toString(), valid, await login(UserRole.AirlineModerator, missing)).expect(404);
      await request(app.getHttpServer()).get(`/api/airlines/${new Types.ObjectId()}/baggage-policy`).expect(404);
    });
  });

  describe('PUT/DELETE /api/flights/:id/cabins/:cabinId/baggage-policy', () => {
    it('overrides the default for a cabin and DELETE restores it', async () => {
      const target = await flight();
      await putDefault(ms.toString(), valid, msModerator).expect(200);

      const set = await cabinPolicy('put', target.id, target.cabinId, { extraBagPrice: 5000, maxExtraBagsPerPassenger: 4 }, msModerator).expect(200);
      expect(set.body).toEqual({
        flightId: target.id, cabinId: target.cabinId, source: 'cabin',
        extraBagPrice: 5000, currency: 'EGP', maxExtraBagsPerPassenger: 4, maxWeightPerBagKg: 23,
      });
      const cleared = await cabinPolicy('delete', target.id, target.cabinId, undefined, msModerator).expect(200);
      expect(cleared.body).toMatchObject({ source: 'airline', extraBagPrice: 15000, maxExtraBagsPerPassenger: 2, maxWeightPerBagKg: 23 });
    });

    it('rejects invalid bodies with 400', async () => {
      const target = await flight();
      await cabinPolicy('put', target.id, target.cabinId, { extraBagPrice: 0, maxExtraBagsPerPassenger: 1 }, msModerator).expect(400);
      await cabinPolicy('put', target.id, target.cabinId, { extraBagPrice: 100 }, msModerator).expect(400);
      expect((await flights.findById(target.id).lean())!.cabins[0].extraBaggage).toBeNull();
    });

    it('returns 401, 403, 404, and 409 as appropriate', async () => {
      const target = await flight();
      await cabinPolicy('put', target.id, target.cabinId, valid).expect(401);
      await cabinPolicy('put', target.id, target.cabinId, valid, await login(UserRole.Administrator)).expect(403);
      const ek = (await airlines.create({ name: 'Emirates', code: 'EK', logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
      await cabinPolicy('put', target.id, target.cabinId, valid, await login(UserRole.AirlineModerator, ek)).expect(403);
      await cabinPolicy('delete', target.id, target.cabinId, undefined, await login(UserRole.AirlineModerator, ek)).expect(403);
      await cabinPolicy('put', new Types.ObjectId().toString(), target.cabinId, valid, msModerator).expect(404);
      await cabinPolicy('put', target.id, new Types.ObjectId().toString(), valid, msModerator).expect(404);
      const departed = await flight({ flightNumber: 'MS7', status: FlightStatus.Departed });
      await cabinPolicy('put', departed.id, departed.cabinId, valid, msModerator).expect(409);
    });
  });
});
