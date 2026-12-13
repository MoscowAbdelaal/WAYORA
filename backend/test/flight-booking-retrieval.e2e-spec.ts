import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { ProviderStatus } from '../src/common/provider-status';
import { Airport, AirportSchema } from '../src/common/reference/airport.schema';
import {
  Airline,
  AirlineSchema,
} from '../src/modules/airlines/schemas/airline.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import {
  AuthSessionService,
  AuthenticatedUser,
} from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { FlightBookingSummaryService } from '../src/modules/flight-bookings/flight-booking-summary.service';
import { FlightBookingService } from '../src/modules/flight-bookings/flight-booking.service';
import { FlightBookingStatus } from '../src/modules/flight-bookings/flight-booking-status';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { FlightBookingReadService } from '../src/modules/flight-bookings/flight-booking-read.service';
import { FlightETicketService } from '../src/modules/flight-bookings/flight-eticket.service';
import { FlightBookingChangeService } from '../src/modules/payments/flight-booking-change.service';
import { FlightBookingsController } from '../src/modules/flight-bookings/flight-bookings.controller';
import {
  FlightBooking,
  FlightBookingSchema,
} from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { CabinType } from '../src/modules/flights/cabin-type';
import { FLIGHT_CLOCK } from '../src/modules/flights/flight-clock';
import {
  Flight,
  FlightSchema,
} from '../src/modules/flights/schemas/flight.schema';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';

jest.setTimeout(180_000);

describe('GET /api/flight-bookings (e2e, FLT-25)', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let bookings: Model<FlightBooking>;
  let airports: Model<Airport>;
  let app: INestApplication<App>;
  const sessions = new Map<string, AuthenticatedUser>();
  const now = new Date('2040-01-01T00:00:00.000Z');

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    connection = await mongoose
      .createConnection(replSet.getUri(), {
        dbName: 'wayora-flight-booking-read-e2e',
      })
      .asPromise();
    flights = connection.model(
      Flight.name,
      FlightSchema,
    ) as unknown as Model<Flight>;
    airlines = connection.model(
      Airline.name,
      AirlineSchema,
    ) as unknown as Model<Airline>;
    bookings = connection.model(
      FlightBooking.name,
      FlightBookingSchema,
    ) as unknown as Model<FlightBooking>;
    airports = connection.model(Airport.name, AirportSchema) as unknown as Model<Airport>;
    await Promise.all(
      [flights, airlines, bookings, airports].map((model) => model.createCollection()),
    );
    await Promise.all([
      airports.createIndexes(),
      flights.createIndexes(),
      airlines.createIndexes(),
      bookings.createIndexes(),
    ]);

    const fixture = await Test.createTestingModule({
      controllers: [FlightBookingsController],
      providers: [
        FlightBookingReadService,
        FlightETicketService,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        { provide: FlightBookingService, useValue: { create: jest.fn() } },
        {
          provide: FlightBookingChangeService,
          useValue: { request: jest.fn(), handleIntent: jest.fn() },
        },
        {
          provide: FlightBookingSummaryService,
          useValue: { createSummary: jest.fn() },
        },
        { provide: FLIGHT_CLOCK, useValue: { now: () => now } },
        ...[
          [FlightBooking.name, bookings],
          [Flight.name, flights],
          [Airline.name, airlines],
          [Airport.name, airports],
        ].map(([name, model]) => ({
          provide: getModelToken(name as string),
          useValue: model,
        })),
        {
          provide: AuthSessionService,
          useValue: {
            authenticateAccessToken: async (token: string) => {
              const user = sessions.get(token);
              if (!user)
                throw new UnauthorizedException('Invalid or expired session');
              return user;
            },
          },
        },
      ],
    }).compile();

    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: validationExceptionFactory,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  beforeEach(async () => {
    sessions.clear();
    await Promise.all([
      flights.deleteMany({}),
      airlines.deleteMany({}),
      bookings.deleteMany({}),
      airports.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await app?.close();
    await connection?.close();
    await replSet?.stop();
  });

  function login(role = UserRole.RegisteredUser) {
    const id = new Types.ObjectId().toString();
    sessions.set(`token-${id}`, {
      id,
      name: role,
      email: `${id}@example.test`,
      role,
      mustChangePassword: false,
    });
    return { id, cookie: `access_token=token-${id}` };
  }

  async function createBooking(ownerId: string) {
    const airline = await airlines.create({
      name: 'Wayora Air',
      code: `W${await airlines.countDocuments()}`,
      logo: { assetId: 'logo', url: 'https://example.test/logo.png' },
      status: ProviderStatus.Active,
    });
    const flight = await flights.create({
      flightNumber: 'WA777',
      airlineId: airline._id,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: new Date('2040-02-01T10:00:00.000Z'),
      arrivalTime: new Date('2040-02-01T14:00:00.000Z'),
      departureLocalDate: '2040-02-01',
      status: FlightStatus.Scheduled,
      cabins: [
        {
          type: CabinType.Economy,
          totalSeats: 5,
          price: 50000,
          currency: 'EGP',
          freeBaggageAllowance: 1,
          maxBaggageWeightKg: 23,
          bookedSeats: 0,
          heldSeats: 0,
        },
      ],
    });
    await airports.bulkWrite([
      { updateOne: { filter: { iata_code: 'CAI' }, update: { $set: { name: 'Cairo International Airport', city_id: 'cairo', country_code: 'EG', time_zone: 'Africa/Cairo' } }, upsert: true } },
      { updateOne: { filter: { iata_code: 'LHR' }, update: { $set: { name: 'Heathrow Airport', city_id: 'london', country_code: 'GB', time_zone: 'Europe/London' } }, upsert: true } },
    ]);
    return bookings.create({
      userId: new Types.ObjectId(ownerId),
      flightId: flight._id,
      cabinId: flight.cabins[0]._id,
      seats: 1,
      passengers: [
        {
          firstName: 'Amira',
          lastName: 'Hassan',
          email: 'amira@example.test',
          dateOfBirth: '1990-04-10',
          passportOrIdNumber: 'PRIVATE-ID-1234',
          extraBags: 1,
          extraBagWeightsKg: [12.5],
        },
      ],
      status: FlightBookingStatus.Confirmed,
      totalAmount: { value: 50000, currency: 'EGP' },
      holdExpiresAt: null,
    });
  }

  function list(cookie?: string) {
    const call = request(app.getHttpServer()).get('/api/flight-bookings');
    return cookie ? call.set('Cookie', cookie) : call;
  }

  function detail(id: string, cookie?: string) {
    const call = request(app.getHttpServer()).get(`/api/flight-bookings/${id}`);
    return cookie ? call.set('Cookie', cookie) : call;
  }

  function ticket(id: string, cookie?: string) {
    const call = request(app.getHttpServer()).get(`/api/flight-bookings/${id}/e-ticket`);
    return cookie ? call.set('Cookie', cookie) : call;
  }

  function preview(body: unknown, cookie?: string) {
    const call = request(app.getHttpServer()).post('/api/flight-bookings/summary').send(body);
    return cookie ? call.set('Cookie', cookie) : call;
  }

  it('requires an authenticated registered user and returns all empty groups', async () => {
    await list().expect(401);
    await list(login(UserRole.AirlineModerator).cookie).expect(403);
    const user = login();
    await list(user.cookie)
      .expect(200)
      .expect({ upcoming: [], past: [], cancelled: [] });
  });

  it('requires a registered user to request the pre-payment flight summary', async () => {
    await preview({}).expect(401);
    await preview({}, login(UserRole.Administrator).cookie).expect(403);
    expect(await bookings.countDocuments()).toBe(0);
  });

  it('requires passenger date of birth and passport or ID before previewing', async () => {
    const traveler = login();
    const invalid = await preview({
      flightId: new Types.ObjectId().toString(),
      cabinId: new Types.ObjectId().toString(),
      passengers: [{ firstName: 'Amira', lastName: 'Hassan', email: 'amira@example.test', extraBags: 1 }],
    }, traveler.cookie).expect(400);
    expect(invalid.body.error.map((error: { field: string }) => error.field)).toEqual(expect.arrayContaining([
      'passengers.0.dateOfBirth',
      'passengers.0.passportOrIdNumber',
    ]));
  });

  it('returns only the signed-in owner’s booking with persisted status and reference', async () => {
    const owner = login();
    const other = login();
    const ownBooking = await createBooking(owner.id);
    await createBooking(other.id);

    const response = await list(owner.cookie)
      .query({ userId: other.id })
      .expect(200);
    expect(response.body.upcoming).toHaveLength(1);
    const returnedBooking = response.body.upcoming[0];
    expect(response.body.upcoming[0]).toMatchObject({
      id: ownBooking._id.toString(),
      status: FlightBookingStatus.Confirmed,
      passengers: [{ firstName: 'Amira' }],
      segments: [
        {
          flight: { flightNumber: 'WA777' },
          cabin: { type: CabinType.Economy },
        },
      ],
    });
    expect(returnedBooking.bookingReference).toEqual(expect.any(String));
    expect(
      (await bookings.findById(ownBooking._id).lean())?.bookingReference,
    ).toBe(returnedBooking.bookingReference);
    expect(JSON.stringify(response.body)).not.toContain(other.id);
    expect(JSON.stringify(response.body)).not.toContain('PRIVATE-ID-1234');
    expect(JSON.stringify(response.body)).not.toContain('dateOfBirth');
  });

  it('returns details to the owner and administrator, but hides another user’s booking', async () => {
    const owner = login();
    const stranger = login();
    const admin = login(UserRole.Administrator);
    const booking = await createBooking(owner.id);

    await detail(booking._id.toString(), owner.cookie).expect(200);
    await detail(booking._id.toString(), stranger.cookie).expect(404);
    await detail(booking._id.toString(), admin.cookie).expect(200);
    await detail('not-an-id', owner.cookie).expect(404);
  });

  it('downloads a valid local-time PDF ticket for paid bookings and enforces ownership', async () => {
    const owner = login();
    const stranger = login();
    const booking = await createBooking(owner.id);
    const id = booking._id.toString();

    await ticket(id).expect(401);
    await ticket(id, stranger.cookie).expect(404);
    const response = await ticket(id, owner.cookie).buffer(true).parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on('data', (chunk: Buffer) => chunks.push(chunk));
      res.on('end', () => callback(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(response.headers['content-type']).toContain('application/pdf');
    expect(response.headers['content-disposition']).toContain('attachment;');
    expect((response.body as Buffer).subarray(0, 5).toString()).toBe('%PDF-');
    expect((response.body as Buffer).length).toBeGreaterThan(100_000);

    await bookings.updateOne({ _id: booking._id }, { $set: { status: FlightBookingStatus.PendingPayment } });
    await ticket(id, owner.cookie).expect(409);
  });
});
