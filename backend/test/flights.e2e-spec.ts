import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { ProviderStatus } from '../src/common/provider-status';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { Airport, AirportSchema } from '../src/common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../src/common/reference/attraction.schema';
import { City, CitySchema } from '../src/common/reference/city.schema';
import { Country, CountrySchema } from '../src/common/reference/country.schema';
import { loadReferenceDatasets, seedReferenceData } from '../src/database/seeds/reference-data.seeder';
import { Airline, AirlineSchema } from '../src/modules/airlines/schemas/airline.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService, AuthenticatedUser } from '../src/modules/auth/auth-session.service';
import { User, UserRole, UserSchema } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { FlightCancellationService } from '../src/modules/flights/flight-cancellation.service';
import { FlightEditingService } from '../src/modules/flights/flight-editing.service';
import { FlightsController } from '../src/modules/flights/flights.controller';
import { FlightsService } from '../src/modules/flights/flights.service';
import { Flight, FlightSchema } from '../src/modules/flights/schemas/flight.schema';

jest.setTimeout(120_000);

describe('POST /api/flights (e2e, FLT-03)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let users: Model<User>;
  let airlines: Model<Airline>;
  // Mixed model types; each use site casts to its concrete Model<T>.
  let models: Record<string, any>;
  let app: INestApplication<App>;
  let sessions: Map<string, AuthenticatedUser>;

  const validFlight = {
    flightNumber: 'MS985',
    departureAirport: 'CAI',
    arrivalAirport: 'LHR',
    departureTime: '2030-12-01T14:30',
    arrivalTime: '2030-12-01T18:45',
  };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-flights-e2e' }).asPromise();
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
    users = models[User.name] as Model<User>;
    airlines = models[Airline.name] as Model<Airline>;
    await seedReferenceData(
      {
        airports: models[Airport.name],
        cities: models[City.name],
        countries: models[Country.name],
        attractions: models[Attraction.name],
      },
      await loadReferenceDatasets(),
    );
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), users.deleteMany({}), airlines.deleteMany({})]);
    await flights.createIndexes();
    sessions = new Map();

    const fixture = await Test.createTestingModule({
      controllers: [FlightsController],
      providers: [
        FlightsService,
        AirportReferenceService,
        // FlightsController also serves FLT-05 edits; those are covered by flight-editing.e2e-spec.ts.
        { provide: FlightEditingService, useValue: {} },
        // FlightsController also serves FLT-06 cancellation; covered by flight-cancellation.e2e-spec.ts.
        { provide: FlightCancellationService, useValue: {} },
        AccessTokenGuard,
        RoleGuard,
        Reflector,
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
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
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

  function post(body: Record<string, unknown>, cookie?: string) {
    const req = request(app.getHttpServer()).post('/api/flights');
    if (cookie) req.set('Cookie', cookie);
    return req.send(body);
  }

  it('creates a Scheduled flight for the moderator\'s airline and stores UTC times', async () => {
    const ms = await airline('MS');
    const moderator = await login(UserRole.AirlineModerator, ms);

    const response = await post({ ...validFlight, flightNumber: ' ms985 ', departureAirport: 'cai' }, moderator).expect(201);

    expect(response.body).toEqual({
      id: expect.any(String),
      flightNumber: 'MS985',
      airlineId: ms.toString(),
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: '2030-12-01T12:30:00.000Z',
      arrivalTime: '2030-12-01T18:45:00.000Z',
      departureLocalTime: '2030-12-01T14:30',
      arrivalLocalTime: '2030-12-01T18:45',
      schedule: { departure: { utc: '2030-12-01T12:30:00Z', local: '2030-12-01T14:30:00+02:00', timeZone: 'Africa/Cairo' }, arrival: { utc: '2030-12-01T18:45:00Z', local: '2030-12-01T18:45:00+00:00', timeZone: 'Europe/London' }, durationMinutes: 375 },
      status: 'Scheduled',
    });
    expect(await flights.findById(response.body.id).lean()).toMatchObject({
      airlineId: ms,
      departureTime: new Date('2030-12-01T12:30:00.000Z'),
      arrivalTime: new Date('2030-12-01T18:45:00.000Z'),
    });
  });

  it('rejects a client-supplied airline ID instead of trusting it', async () => {
    const ms = await airline('MS');
    const ek = await airline('EK');
    const moderator = await login(UserRole.AirlineModerator, ms);

    await post({ ...validFlight, airlineId: ek.toString() }, moderator).expect(400);
    expect(await flights.countDocuments()).toBe(0);
  });

  it('rejects unauthenticated requests with 401', async () => {
    await post(validFlight).expect(401);
    await post(validFlight, 'access_token=forged').expect(401);
    expect(await flights.countDocuments()).toBe(0);
  });

  it.each([UserRole.RegisteredUser, UserRole.Administrator, UserRole.HotelModerator])(
    'rejects a %s with 403',
    async (role) => {
      const ms = await airline('MS');
      await post(validFlight, await login(role, ms)).expect(403);
      expect(await flights.countDocuments()).toBe(0);
    },
  );

  it('rejects moderators without an active assigned airline with 403', async () => {
    await post(validFlight, await login(UserRole.AirlineModerator)).expect(403);
    await post(validFlight, await login(UserRole.AirlineModerator, new Types.ObjectId())).expect(403);
    const suspended = await airline('MS', ProviderStatus.Deactivated);
    const response = await post(validFlight, await login(UserRole.AirlineModerator, suspended)).expect(403);
    expect(response.body.message).toBe('Your airline has been deactivated and cannot create flights');
    expect(await flights.countDocuments()).toBe(0);
  });

  it.each([
    ['flightNumber', { flightNumber: undefined }],
    ['flightNumber', { flightNumber: 'MS' }],
    ['flightNumber', { flightNumber: 'MS12345' }],
    ['flightNumber', { flightNumber: 'MS98A' }],
    ['departureAirport', { departureAirport: undefined }],
    ['departureAirport', { departureAirport: 'Cairo' }],
    ['arrivalAirport', { arrivalAirport: 'L1' }],
    ['departureTime', { departureTime: undefined }],
    ['departureTime', { departureTime: '2030-12-01T14:30:00Z' }],
    ['departureTime', { departureTime: '2030-12-01T14:30+02:00' }],
    ['arrivalTime', { arrivalTime: '01/12/2030 18:45' }],
    ['arrivalTime', { arrivalTime: 1_900_000_000_000 }],
  ])('rejects an invalid %s (%j) with 400 and saves nothing', async (field, override) => {
    const moderator = await login(UserRole.AirlineModerator, await airline('MS'));
    const response = await post({ ...validFlight, ...override }, moderator).expect(400);
    expect(JSON.stringify(response.body.message)).toContain(field);
    expect(await flights.countDocuments()).toBe(0);
  });

  it.each([
    ['unknown departure airport', { departureAirport: 'XXX' }, 'departureAirport'],
    ['unknown arrival airport', { arrivalAirport: 'LAX' }, 'arrivalAirport'],
    ['identical airports', { arrivalAirport: 'CAI' }, 'arrivalAirport'],
    ['flight number of another airline', { flightNumber: 'EK985' }, 'flightNumber'],
    ['impossible calendar date', { departureTime: '2030-02-30T10:00' }, 'departureTime'],
    ['past departure', { departureTime: '2020-12-01T14:30', arrivalTime: '2020-12-01T18:45' }, 'departureTime'],
    ['arrival before departure in UTC', { departureAirport: 'JFK', arrivalAirport: 'CAI', departureTime: '2030-01-15T10:00', arrivalTime: '2030-01-15T16:00' }, 'arrivalTime'],
    ['DST gap in London', { departureAirport: 'LHR', arrivalAirport: 'CAI', departureTime: '2030-03-31T01:30', arrivalTime: '2030-03-31T09:00' }, 'departureTime'],
    ['DST overlap in New York', { departureAirport: 'CAI', arrivalAirport: 'JFK', departureTime: '2030-11-02T20:00', arrivalTime: '2030-11-03T01:30' }, 'arrivalTime'],
  ])('rejects %s with a field-level 400', async (_case, override, field) => {
    const moderator = await login(UserRole.AirlineModerator, await airline('MS'));
    const response = await post({ ...validFlight, ...override }, moderator).expect(400);
    expect(response.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
    expect(await flights.countDocuments()).toBe(0);
  });

  it('accepts a later local arrival string that is also later in UTC across the date line', async () => {
    const moderator = await login(UserRole.AirlineModerator, await airline('MS'));
    const response = await post({
      ...validFlight,
      departureAirport: 'HND',
      arrivalAirport: 'JFK',
      departureTime: '2030-01-15T18:00',
      arrivalTime: '2030-01-15T17:00',
    }, moderator).expect(201);
    expect(response.body).toMatchObject({ departureTime: '2030-01-15T09:00:00.000Z', arrivalTime: '2030-01-15T22:00:00.000Z' });
  });

  it('rejects a duplicate flight number on the same local date with 409, and allows other dates and airlines', async () => {
    const ms = await airline('MS');
    const moderator = await login(UserRole.AirlineModerator, ms);
    await post(validFlight, moderator).expect(201);

    const duplicate = await post({ ...validFlight, departureTime: '2030-12-01T21:00', arrivalTime: '2030-12-02T02:00' }, moderator).expect(409);
    expect(duplicate.body.message).toEqual([
      'Your airline already has this flight number departing on 2030-12-01 (departure airport local date)',
    ]);

    await post({ ...validFlight, departureTime: '2030-12-02T14:30', arrivalTime: '2030-12-02T18:45' }, moderator).expect(201);
    const other = await login(UserRole.AirlineModerator, await airline('M1'));
    await post({ ...validFlight, flightNumber: 'M1985' }, other).expect(201);
    expect(await flights.countDocuments()).toBe(3);
  });
});
