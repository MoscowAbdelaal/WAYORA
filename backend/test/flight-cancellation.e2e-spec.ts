import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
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
import { Airline, AirlineSchema } from '../src/modules/airlines/schemas/airline.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService, AuthenticatedUser } from '../src/modules/auth/auth-session.service';
import { User, UserRole, UserSchema } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { FlightBookingCancellationService } from '../src/modules/flight-bookings/flight-booking-cancellation.service';
import { FlightBookingStatus } from '../src/modules/flight-bookings/flight-booking-status';
import { FlightBooking, FlightBookingSchema } from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { CabinType } from '../src/modules/flights/cabin-type';
import { FLIGHT_CANCELLATION_HANDLER } from '../src/modules/flights/flight-booking-integration';
import { FlightCancellationService } from '../src/modules/flights/flight-cancellation.service';
import { FlightInventoryService } from '../src/modules/flights/flight-inventory.service';
import { FlightEditingService } from '../src/modules/flights/flight-editing.service';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { FlightsController } from '../src/modules/flights/flights.controller';
import { FlightsService } from '../src/modules/flights/flights.service';
import { Flight, FlightSchema } from '../src/modules/flights/schemas/flight.schema';
import { NotificationService } from '../src/modules/notifications/notification.service';
import { Notification, NotificationSchema } from '../src/modules/notifications/schemas/notification.schema';
import { RefundService } from '../src/modules/payments/refund.service';
import { Refund, RefundSchema } from '../src/modules/payments/schemas/refund.schema';
import { Payment, PaymentSchema, PaymentStatus } from '../src/modules/payments/schemas/payment.schema';

jest.setTimeout(180_000);

describe('POST /api/flights/:id/cancel (e2e, FLT-06)', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  // Mixed model types; each use site casts to its concrete Model<T>.
  let models: Record<string, any>;
  let flights: Model<Flight>;
  let bookings: Model<FlightBooking>;
  let refunds: Model<Refund>;
  let notifications: Model<Notification>;
  let app: INestApplication<App>;
  let sessions: Map<string, AuthenticatedUser>;
  let ms: Types.ObjectId;
  let msModerator: string;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    connection = await mongoose.createConnection(replSet.getUri(), { dbName: 'wayora-cancellation-e2e' }).asPromise();
    models = {
      [Airport.name]: connection.model(Airport.name, AirportSchema),
      [City.name]: connection.model(City.name, CitySchema),
      [Country.name]: connection.model(Country.name, CountrySchema),
      [Attraction.name]: connection.model(Attraction.name, AttractionSchema),
      [Flight.name]: connection.model(Flight.name, FlightSchema),
      [Airline.name]: connection.model(Airline.name, AirlineSchema),
      [User.name]: connection.model(User.name, UserSchema),
      [Notification.name]: connection.model(Notification.name, NotificationSchema),
      [FlightBooking.name]: connection.model(FlightBooking.name, FlightBookingSchema),
      [Refund.name]: connection.model(Refund.name, RefundSchema),
      [Payment.name]: connection.model(Payment.name, PaymentSchema),
    };
    flights = models[Flight.name] as Model<Flight>;
    bookings = models[FlightBooking.name] as Model<FlightBooking>;
    refunds = models[Refund.name] as Model<Refund>;
    notifications = models[Notification.name] as Model<Notification>;
    await seedReferenceData(
      { airports: models[Airport.name], cities: models[City.name], countries: models[Country.name], attractions: models[Attraction.name] },
      await loadReferenceDatasets(),
    );
    await Promise.all(Object.values(models).map((model) => model.createCollection()));
    await Promise.all([flights.createIndexes(), refunds.createIndexes()]);
  });

  beforeEach(async () => {
    await Promise.all(([flights, bookings, refunds, models[Payment.name], notifications, models[User.name], models[Airline.name]] as Model<any>[]).map((model) => model.deleteMany({})));
    sessions = new Map();
    const fixture = await Test.createTestingModule({
      controllers: [FlightsController],
      providers: [
        FlightsService,
        FlightCancellationService,
        AirportReferenceService,
        NotificationService,
        RefundService,
        FlightInventoryService,
        FlightBookingCancellationService,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        { provide: FlightEditingService, useValue: {} },
        { provide: FLIGHT_CANCELLATION_HANDLER, useExisting: FlightBookingCancellationService },
        { provide: PlatformCurrencyService, useFactory: () => new PlatformCurrencyService({ get: () => 'EGP' } as unknown as ConfigService, models[Country.name]) },
        { provide: getConnectionToken(), useValue: connection },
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

    ms = (await models[Airline.name].create({ name: 'EgyptAir', code: 'MS', logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
    msModerator = await login(UserRole.AirlineModerator, ms);
  });

  afterEach(async () => app.close());

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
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

  async function flightWithBookings(overrides: Record<string, unknown> = {}) {
    const flight = await flights.create({
      flightNumber: 'MS985', airlineId: ms, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-01T12:30:00Z'), arrivalTime: new Date('2030-12-01T18:45:00Z'),
      departureLocalDate: '2030-12-01', status: FlightStatus.Scheduled,
      cabins: [{ type: CabinType.Economy, totalSeats: 100, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23, bookedSeats: 1, heldSeats: 1 }],
      ...overrides,
    });
    const base = {
      flightId: flight._id,
      cabinId: flight.cabins[0]._id,
      seats: 1,
      passengers: [{ firstName: 'Test', lastName: 'Passenger', email: 'passenger@example.com', extraBags: 0 }],
      totalAmount: { value: 45050, currency: 'EGP' },
    };
    const [confirmedBooking] = await bookings.create([
      { ...base, userId: new Types.ObjectId(), status: FlightBookingStatus.Confirmed },
      { ...base, userId: new Types.ObjectId(), status: FlightBookingStatus.PendingPayment, holdExpiresAt: new Date(Date.now() + 600_000) },
      { ...base, userId: new Types.ObjectId(), status: FlightBookingStatus.Expired },
    ]);
    await models[Payment.name].create({
      bookingType: 'flight', bookingId: confirmedBooking._id, userId: confirmedBooking.userId,
      acceptanceId: new Types.ObjectId(), holdExpiresAt: new Date(Date.now() - 60_000),
      stripePaymentId: `pi_test_${confirmedBooking.id}`, amount: confirmedBooking.totalAmount.value,
      currency: confirmedBooking.totalAmount.currency, status: PaymentStatus.Succeeded,
    });
    return flight;
  }

  const cancel = (id: string, body: unknown, cookie?: string) => {
    const req = request(app.getHttpServer()).post(`/api/flights/${id}/cancel`);
    if (cookie) req.set('Cookie', cookie);
    return req.send(body as object);
  };

  async function expectUnchanged(flightId: string) {
    expect((await flights.findById(flightId).lean())!.status).toBe(FlightStatus.Scheduled);
    expect(await bookings.countDocuments({ status: FlightBookingStatus.Confirmed })).toBe(1);
    expect(await refunds.countDocuments()).toBe(0);
    expect(await notifications.countDocuments()).toBe(0);
  }

  it('cancels the flight with confirmation and reports bookings, refunds, holds, and notifications', async () => {
    const flight = await flightWithBookings();
    const response = await cancel(flight.id, { confirmCancellation: true }, msModerator).expect(200);

    expect(response.body).toMatchObject({
      flight: { id: flight.id, status: 'Cancelled', departureLocalTime: '2030-12-01T14:30' },
      cancelledAt: expect.any(String),
      cancelledBookings: 1,
      refundsRequested: 1,
      releasedHolds: 1,
      notifications: { sent: 2, failed: 0 },
    });
    expect(await refunds.find().lean()).toEqual([expect.objectContaining({ percentage: 100, status: 'Pending', amount: { value: 45050, currency: 'EGP' } })]);
    expect(await bookings.countDocuments({ status: FlightBookingStatus.Expired })).toBe(2);
  });

  it.each([
    ['no body', {}],
    ['false', { confirmCancellation: false }],
    ['the string "true"', { confirmCancellation: 'true' }],
    ['1', { confirmCancellation: 1 }],
  ])('rejects confirmation %s with a field-level 400 and changes nothing', async (_case, body) => {
    const flight = await flightWithBookings();
    const response = await cancel(flight.id, body, msModerator).expect(400);
    expect(response.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'confirmCancellation' })]));
    await expectUnchanged(flight.id);
  });

  it('rejects an extra airlineId field', async () => {
    const flight = await flightWithBookings();
    await cancel(flight.id, { confirmCancellation: true, airlineId: new Types.ObjectId().toString() }, msModerator).expect(400);
    await expectUnchanged(flight.id);
  });

  it('rejects unauthenticated requests and other roles', async () => {
    const flight = await flightWithBookings();
    await cancel(flight.id, { confirmCancellation: true }).expect(401);
    for (const role of [UserRole.RegisteredUser, UserRole.Administrator, UserRole.HotelModerator]) {
      await cancel(flight.id, { confirmCancellation: true }, await login(role, ms)).expect(403);
    }
    await expectUnchanged(flight.id);
  });

  it('rejects a moderator of another airline with 403', async () => {
    const flight = await flightWithBookings();
    const ek = (await models[Airline.name].create({ name: 'Emirates', code: 'EK', logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
    const response = await cancel(flight.id, { confirmCancellation: true }, await login(UserRole.AirlineModerator, ek)).expect(403);
    expect(response.body.message).toBe("You can only cancel your own airline's flights");
    await expectUnchanged(flight.id);
  });

  it('returns 409 Departed for a Scheduled flight whose departure time has passed, before the departure job runs (FLT-30)', async () => {
    const overdue = await flightWithBookings({
      departureTime: new Date('2020-01-01T08:00:00Z'), arrivalTime: new Date('2020-01-01T12:00:00Z'), departureLocalDate: '2020-01-01',
    });
    const response = await cancel(overdue.id, { confirmCancellation: true }, msModerator).expect(409);
    expect(response.body.message).toBe('Only Scheduled flights can be cancelled; this flight is Departed');
    await expectUnchanged(overdue.id);
  });

  it('returns 404 for a missing flight and 409 for an already cancelled or departed flight', async () => {
    await cancel(new Types.ObjectId().toString(), { confirmCancellation: true }, msModerator).expect(404);
    const flight = await flightWithBookings();
    await cancel(flight.id, { confirmCancellation: true }, msModerator).expect(200);
    const again = await cancel(flight.id, { confirmCancellation: true }, msModerator).expect(409);
    expect(again.body.message).toBe('Only Scheduled flights can be cancelled; this flight is Cancelled');
    expect(await refunds.countDocuments()).toBe(1);
    expect(await notifications.countDocuments()).toBe(2);

    await bookings.deleteMany({});
    const departed = await flightWithBookings({ flightNumber: 'MS7', status: FlightStatus.Departed });
    await cancel(departed.id, { confirmCancellation: true }, msModerator).expect(409);
  });

  it('handles concurrent HTTP cancellations with exactly one success and one refund per booking', async () => {
    const flight = await flightWithBookings();
    const statuses = (await Promise.all(Array.from({ length: 3 }, () => cancel(flight.id, { confirmCancellation: true }, msModerator))))
      .map((response) => response.status).sort();
    expect(statuses).toEqual([200, 409, 409]);
    expect(await refunds.countDocuments()).toBe(1);
  });
});
