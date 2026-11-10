import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { ProviderStatus } from '../src/common/provider-status';
import { PlatformCurrencyService } from '../src/common/currency/platform-currency.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { Airline, AirlineSchema } from '../src/modules/airlines/schemas/airline.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService, AuthenticatedUser } from '../src/modules/auth/auth-session.service';
import { User, UserRole, UserSchema } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { FlightCabinsController } from '../src/modules/flights/flight-cabins.controller';
import { FlightCabinsService } from '../src/modules/flights/flight-cabins.service';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { FlightsService } from '../src/modules/flights/flights.service';
import { Flight, FlightSchema } from '../src/modules/flights/schemas/flight.schema';

jest.setTimeout(120_000);

const economy = { type: 'Economy', totalSeats: 150, price: 45050, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 };

describe('POST /api/flights/:id/cabins (e2e, FLT-04)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let users: Model<User>;
  let airlines: Model<Airline>;
  let app: INestApplication<App>;
  let sessions: Map<string, AuthenticatedUser>;
  let ms: Types.ObjectId;
  let msModerator: string;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-cabins-e2e' }).asPromise();
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), users.deleteMany({}), airlines.deleteMany({})]);
    sessions = new Map();
    const fixture = await Test.createTestingModule({
      controllers: [FlightCabinsController],
      providers: [
        FlightCabinsService,
        FlightsService,
        { provide: PlatformCurrencyService, useValue: { getCurrency: jest.fn(async () => 'EGP') } },
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        { provide: AirportReferenceService, useValue: {} },
        { provide: getModelToken(Flight.name), useValue: flights },
        { provide: getModelToken(User.name), useValue: users },
        { provide: getModelToken(Airline.name), useValue: airlines },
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
    // Same pipe options as main.ts, including implicit conversion.
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    ms = await airline('MS');
    msModerator = await login(UserRole.AirlineModerator, ms);
  });

  afterEach(async () => app.close());

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function airline(code: string, status = ProviderStatus.Active) {
    return (await airlines.create({ name: `${code} Air`, code, status, logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
  }

  async function login(role: UserRole, assignedProviderId?: Types.ObjectId): Promise<string> {
    const user = await users.create({
      name: role,
      email: `${new Types.ObjectId()}@example.com`,
      passwordHash: 'hash',
      role,
      termsAndPrivacyConsent: true,
      assignedProviderId: assignedProviderId ?? null,
    });
    const token = `token-${user.id}`;
    sessions.set(token, { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false });
    return `access_token=${token}`;
  }

  async function flight(airlineId = ms, status = FlightStatus.Scheduled): Promise<string> {
    return (await flights.create({
      flightNumber: `MS${Math.floor(Math.random() * 9000) + 1000}`,
      airlineId,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-01T12:30:00Z'),
      arrivalTime: new Date('2030-12-01T18:45:00Z'),
      departureLocalDate: '2030-12-01',
      status,
    })).id;
  }

  function post(flightId: string, body: unknown, cookie?: string) {
    const req = request(app.getHttpServer()).post(`/api/flights/${flightId}/cabins`);
    if (cookie) req.set('Cookie', cookie);
    return req.send(body as object);
  }

  async function cabinCount(flightId: string) {
    return (await flights.findById(flightId).lean())!.cabins.length;
  }

  it('lets the moderator configure all four categories for their own flight', async () => {
    const flightId = await flight();
    const response = await post(flightId, {
      cabins: [
        economy,
        { ...economy, type: 'Premium Economy', totalSeats: 40, price: 89900, freeBaggageAllowance: 2 },
        { ...economy, type: 'Business', totalSeats: 24, price: 250000, freeBaggageAllowance: 2, maxBaggageWeightKg: 32 },
        { ...economy, type: 'First', totalSeats: 8, price: 600000, freeBaggageAllowance: 0, maxBaggageWeightKg: 32.5 },
      ],
    }, msModerator).expect(201);

    expect(response.body.flightId).toBe(flightId);
    expect(response.body.cabins).toEqual([
      { id: expect.any(String), ...economy, currency: 'EGP' },
      { id: expect.any(String), ...economy, currency: 'EGP', type: 'Premium Economy', totalSeats: 40, price: 89900, freeBaggageAllowance: 2 },
      { id: expect.any(String), ...economy, currency: 'EGP', type: 'Business', totalSeats: 24, price: 250000, freeBaggageAllowance: 2, maxBaggageWeightKg: 32 },
      { id: expect.any(String), ...economy, currency: 'EGP', type: 'First', totalSeats: 8, price: 600000, freeBaggageAllowance: 0, maxBaggageWeightKg: 32.5 },
    ]);
    expect(await cabinCount(flightId)).toBe(4);
  });

  it('rejects unauthenticated requests with 401', async () => {
    const flightId = await flight();
    await post(flightId, { cabins: [economy] }).expect(401);
    await post(flightId, { cabins: [economy] }, 'access_token=forged').expect(401);
    expect(await cabinCount(flightId)).toBe(0);
  });

  it.each([UserRole.RegisteredUser, UserRole.Administrator, UserRole.HotelModerator])('rejects a %s with 403', async (role) => {
    const flightId = await flight();
    await post(flightId, { cabins: [economy] }, await login(role, ms)).expect(403);
    expect(await cabinCount(flightId)).toBe(0);
  });

  it("rejects a moderator of another airline with 403", async () => {
    const flightId = await flight();
    const ekModerator = await login(UserRole.AirlineModerator, await airline('EK'));
    const response = await post(flightId, { cabins: [economy] }, ekModerator).expect(403);
    expect(response.body.message).toBe("You can only configure cabins for your own airline's flights");
    expect(await cabinCount(flightId)).toBe(0);
  });

  it('rejects unassigned moderators and deactivated airlines with 403', async () => {
    const flightId = await flight();
    await post(flightId, { cabins: [economy] }, await login(UserRole.AirlineModerator)).expect(403);
    const suspended = await airline('SV', ProviderStatus.Deactivated);
    await post(await flight(suspended), { cabins: [economy] }, await login(UserRole.AirlineModerator, suspended)).expect(403);
  });

  it('returns 404 for a missing or malformed flight', async () => {
    await post(new Types.ObjectId().toString(), { cabins: [economy] }, msModerator).expect(404);
    await post('not-an-id', { cabins: [economy] }, msModerator).expect(404);
  });

  it.each([FlightStatus.Departed, FlightStatus.Cancelled])('rejects a %s flight with 409', async (status) => {
    const flightId = await flight(ms, status);
    await post(flightId, { cabins: [economy] }, msModerator).expect(409);
  });

  it('rejects a category that already exists on the flight with 409', async () => {
    const flightId = await flight();
    await post(flightId, { cabins: [economy] }, msModerator).expect(201);
    const response = await post(flightId, { cabins: [{ ...economy, type: 'First' }, economy] }, msModerator).expect(409);
    expect(response.body.message).toEqual(['This flight already has a cabin for: Economy']);
    expect(await cabinCount(flightId)).toBe(1);
  });

  it.each([
    ['unknown category', { ...economy, type: 'Super Economy' }, 'type'],
    ['lowercase category', { ...economy, type: 'economy' }, 'type'],
    ['zero seats', { ...economy, totalSeats: 0 }, 'totalSeats'],
    ['negative seats', { ...economy, totalSeats: -5 }, 'totalSeats'],
    ['fractional seats', { ...economy, totalSeats: 10.5 }, 'totalSeats'],
    ['seats as a string', { ...economy, totalSeats: '150' }, 'totalSeats'],
    ['seats as a boolean', { ...economy, totalSeats: true }, 'totalSeats'],
    ['zero price', { ...economy, price: 0 }, 'price'],
    ['negative price', { ...economy, price: -100 }, 'price'],
    ['fractional minor-unit price', { ...economy, price: 450.5 }, 'price'],
    ['price as a string', { ...economy, price: '45050' }, 'price'],
    ['negative baggage allowance', { ...economy, freeBaggageAllowance: -1 }, 'freeBaggageAllowance'],
    ['fractional baggage allowance', { ...economy, freeBaggageAllowance: 1.5 }, 'freeBaggageAllowance'],
    ['zero bag weight', { ...economy, maxBaggageWeightKg: 0 }, 'maxBaggageWeightKg'],
    ['negative bag weight', { ...economy, maxBaggageWeightKg: -23 }, 'maxBaggageWeightKg'],
    ['bag weight as a string', { ...economy, maxBaggageWeightKg: '23kg' }, 'maxBaggageWeightKg'],
    ['missing seats', { type: 'Economy', price: 45050, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }, 'totalSeats'],
    ['missing price', { type: 'Economy', totalSeats: 150, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }, 'price'],
    ['missing baggage allowance', { type: 'Economy', totalSeats: 150, price: 45050, maxBaggageWeightKg: 23 }, 'freeBaggageAllowance'],
    ['missing bag weight', { type: 'Economy', totalSeats: 150, price: 45050, freeBaggageAllowance: 1 }, 'maxBaggageWeightKg'],
    ['client-supplied currency', { ...economy, currency: 'USD' }, 'currency'],
  ])('rejects %s with 400 and saves nothing', async (_case, invalidCabin, field) => {
    const flightId = await flight();
    const response = await post(flightId, { cabins: [invalidCabin] }, msModerator).expect(400);
    expect(JSON.stringify(response.body.message)).toContain(field);
    expect(await cabinCount(flightId)).toBe(0);
  });

  it('saves nothing when one cabin among several is invalid', async () => {
    const flightId = await flight();
    await post(flightId, {
      cabins: [economy, { ...economy, type: 'Business' }, { ...economy, type: 'First', price: 0 }],
    }, msModerator).expect(400);
    expect(await cabinCount(flightId)).toBe(0);
  });

  it('rejects a category repeated within one request', async () => {
    const flightId = await flight();
    const response = await post(flightId, { cabins: [economy, { ...economy, totalSeats: 10 }] }, msModerator).expect(400);
    expect(response.body.message).toEqual(['cabins must not repeat a cabin category']);
    expect(await cabinCount(flightId)).toBe(0);
  });

  it.each([
    ['an empty list', { cabins: [] }],
    ['more than four cabins', { cabins: [economy, economy, economy, economy, economy] }],
    ['a missing cabins field', {}],
    ['a single cabin object instead of a list', economy],
    ['an airlineId field', { cabins: [economy], airlineId: new Types.ObjectId().toString() }],
  ])('rejects %s with 400', async (_case, body) => {
    const flightId = await flight();
    await post(flightId, body, msModerator).expect(400);
    expect(await cabinCount(flightId)).toBe(0);
  });
});
