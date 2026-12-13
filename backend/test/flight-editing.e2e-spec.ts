import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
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
import { NotificationService } from '../src/modules/notifications/notification.service';
import { Notification, NotificationSchema } from '../src/modules/notifications/schemas/notification.schema';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { FlightBookingStatus } from '../src/modules/flight-bookings/flight-booking-status';
import { FlightBooking, FlightBookingSchema } from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { CabinType } from '../src/modules/flights/cabin-type';
import { FLIGHT_BOOKING_EDIT_GUARD, FLIGHT_BOOKING_NOTIFICATION_SOURCE } from '../src/modules/flights/flight-booking-integration';
import { FlightCabinsController } from '../src/modules/flights/flight-cabins.controller';
import { FlightCabinsService } from '../src/modules/flights/flight-cabins.service';
import { FlightCancellationService } from '../src/modules/flights/flight-cancellation.service';
import { FlightEditingService } from '../src/modules/flights/flight-editing.service';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { FlightsController } from '../src/modules/flights/flights.controller';
import { FlightsService } from '../src/modules/flights/flights.service';
import { Flight, FlightSchema } from '../src/modules/flights/schemas/flight.schema';

jest.setTimeout(120_000);

describe('Flight editing endpoints (e2e, FLT-05)', () => {
  let mongo: MongoMemoryReplSet;
  let connection: Connection;
  // Mixed model types; each use site casts to its concrete Model<T>.
  let models: Record<string, any>;
  let flights: Model<Flight>;
  let notifications: Model<Notification>;
  let app: INestApplication<App>;
  let sessions: Map<string, AuthenticatedUser>;
  let confirmed: { bookingId: string; userId: string }[];
  let hasBooking = false;
  let ms: Types.ObjectId;
  let msModerator: string;

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-flight-editing-e2e' }).asPromise();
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
    };
    flights = models[Flight.name] as Model<Flight>;
    notifications = models[Notification.name] as Model<Notification>;
    await seedReferenceData(
      { airports: models[Airport.name], cities: models[City.name], countries: models[Country.name], attractions: models[Attraction.name] },
      await loadReferenceDatasets(),
    );
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), models[User.name].deleteMany({}), models[Airline.name].deleteMany({}), notifications.deleteMany({})]);
    await flights.createIndexes();
    sessions = new Map();
    confirmed = [];
    hasBooking = false;
    const fixture = await Test.createTestingModule({
      controllers: [FlightsController, FlightCabinsController],
      providers: [
        FlightsService,
        FlightCabinsService,
        FlightEditingService,
        AirportReferenceService,
        // FlightsController also serves FLT-06 cancellation; covered by flight-cancellation.e2e-spec.ts.
        { provide: FlightCancellationService, useValue: {} },
        NotificationService,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        ...Object.entries(models).map(([name, model]) => ({ provide: getModelToken(name), useValue: model })),
        // PAY-04 (60de14c) made FlightCabinsService depend on the platform currency.
        { provide: PlatformCurrencyService, useFactory: () => new PlatformCurrencyService({ get: () => 'EGP' } as unknown as ConfigService, models[Country.name]) },
        { provide: FLIGHT_BOOKING_NOTIFICATION_SOURCE, useValue: { listConfirmedBookings: async () => confirmed } },
        { provide: FLIGHT_BOOKING_EDIT_GUARD, useValue: { hasAnyBooking: async () => hasBooking } },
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
    return flights.create({
      flightNumber: 'MS985', airlineId: ms, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-01T12:30:00Z'), arrivalTime: new Date('2030-12-01T18:45:00Z'),
      departureLocalDate: '2030-12-01', status: FlightStatus.Scheduled,
      cabins: [{ type: CabinType.Economy, totalSeats: 100, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23, bookedSeats: 0, heldSeats: 0 }],
      ...overrides,
    });
  }

  const patchFlight = (id: string, body: object, cookie?: string) => {
    const req = request(app.getHttpServer()).patch(`/api/flights/${id}`);
    if (cookie) req.set('Cookie', cookie);
    return req.send(body);
  };
  const patchCabin = (id: string, cabinId: string, body: object, cookie?: string) => {
    const req = request(app.getHttpServer()).patch(`/api/flights/${id}/cabins/${cabinId}`);
    if (cookie) req.set('Cookie', cookie);
    return req.send(body);
  };

  describe('PATCH /api/flights/:id', () => {
    it('updates times, stores UTC, and notifies Confirmed booking owners', async () => {
      const created = await flight();
      confirmed = [{ bookingId: 'booking-1', userId: 'user-1' }];
      const response = await patchFlight(created.id, { departureTime: '2030-12-01T15:00', arrivalTime: '2030-12-01T19:15' }, msModerator).expect(200);

      expect(response.body).toEqual({
        flight: {
          id: created.id, flightNumber: 'MS985', airlineId: ms.toString(), departureAirport: 'CAI', arrivalAirport: 'LHR',
          departureTime: '2030-12-01T13:00:00.000Z', arrivalTime: '2030-12-01T19:15:00.000Z',
          departureLocalTime: '2030-12-01T15:00', arrivalLocalTime: '2030-12-01T19:15', status: 'Scheduled',
          schedule: { departure: { utc: '2030-12-01T13:00:00Z', local: '2030-12-01T15:00:00+02:00', timeZone: 'Africa/Cairo' }, arrival: { utc: '2030-12-01T19:15:00Z', local: '2030-12-01T19:15:00+00:00', timeZone: 'Europe/London' }, durationMinutes: 375 },
        },
        notifications: { sent: 1, failed: 0 },
      });
      expect(await notifications.find().lean()).toEqual([expect.objectContaining({ userId: 'user-1', bookingId: 'booking-1', type: 'flight_schedule_change' })]);
    });

    it('rejects unauthenticated requests and other roles', async () => {
      const created = await flight();
      await patchFlight(created.id, { departureTime: '2030-12-01T15:00' }).expect(401);
      for (const role of [UserRole.RegisteredUser, UserRole.Administrator, UserRole.HotelModerator]) {
        await patchFlight(created.id, { departureTime: '2030-12-01T15:00' }, await login(role, ms)).expect(403);
      }
      expect((await flights.findById(created.id).lean())!.departureTime).toEqual(new Date('2030-12-01T12:30:00Z'));
    });

    it("rejects a moderator of another airline with 403", async () => {
      const created = await flight();
      const ek = (await models[Airline.name].create({ name: 'Emirates', code: 'EK', logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
      await patchFlight(created.id, { departureTime: '2030-12-01T15:00' }, await login(UserRole.AirlineModerator, ek)).expect(403);
    });

    it.each([
      ['flightNumber', { flightNumber: 'MS986' }],
      ['airlineId', { airlineId: new Types.ObjectId().toString() }],
      ['status', { status: 'Cancelled' }],
    ])('rejects the non-editable field %s with a field-level 400 and keeps the flight unchanged', async (field, body) => {
      const created = await flight();
      const response = await patchFlight(created.id, { ...body, departureTime: '2030-12-01T15:00' }, msModerator).expect(400);
      expect(response.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
      expect(await flights.findById(created.id).lean()).toMatchObject({ departureAirport: 'CAI', arrivalAirport: 'LHR', flightNumber: 'MS985', departureTime: new Date('2030-12-01T12:30:00Z') });
    });

    it('allows an airline moderator to change airports before the first booking, with both new local times', async () => {
      const created = await flight();
      const response = await patchFlight(created.id, {
        departureAirport: 'JFK', departureTime: '2030-12-01T10:00', arrivalTime: '2030-12-01T19:15',
      }, msModerator).expect(200);
      expect(response.body.flight).toMatchObject({
        departureAirport: 'JFK', arrivalAirport: 'LHR', departureTime: '2030-12-01T15:00:00.000Z',
        arrivalTime: '2030-12-01T19:15:00.000Z',
      });
    });

    it('rejects an airport change once any booking exists and leaves the route unchanged', async () => {
      const created = await flight();
      hasBooking = true;
      await patchFlight(created.id, {
        departureAirport: 'JFK', departureTime: '2030-12-01T10:00', arrivalTime: '2030-12-01T19:15',
      }, msModerator).expect(409);
      expect(await flights.findById(created.id).lean()).toMatchObject({ departureAirport: 'CAI', arrivalAirport: 'LHR' });
    });

    it('requires both local times and rejects identical airports for route changes', async () => {
      const created = await flight();
      const missingTimes = await patchFlight(created.id, { departureAirport: 'JFK' }, msModerator).expect(400);
      expect(missingTimes.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'body' })]));
      const sameAirport = await patchFlight(created.id, {
        departureAirport: 'LHR', arrivalAirport: 'LHR', departureTime: '2030-12-01T15:00', arrivalTime: '2030-12-01T19:15',
      }, msModerator).expect(400);
      expect(sameAirport.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'arrivalAirport' })]));
    });

    it.each([
      ['empty body', {}, 'body'],
      ['offset in time', { departureTime: '2030-12-01T15:00+02:00' }, 'departureTime'],
      ['past departure', { departureTime: '2020-12-01T15:00' }, 'departureTime'],
      ['arrival before departure', { arrivalTime: '2030-12-01T12:00' }, 'arrivalTime'],
    ])('rejects %s with a field-level 400 and sends no notification', async (_case, body, field) => {
      const created = await flight();
      confirmed = [{ bookingId: 'b1', userId: 'u1' }];
      const response = await patchFlight(created.id, body, msModerator).expect(400);
      expect(response.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
      expect(await notifications.countDocuments()).toBe(0);
    });

    it('returns 404 for a missing flight and 409 for a non-Scheduled flight', async () => {
      await patchFlight(new Types.ObjectId().toString(), { departureTime: '2030-12-01T15:00' }, msModerator).expect(404);
      await patchFlight('not-an-id', { departureTime: '2030-12-01T15:00' }, msModerator).expect(404);
      const departed = await flight({ status: FlightStatus.Departed });
      const response = await patchFlight(departed.id, { departureTime: '2030-12-01T15:00' }, msModerator).expect(409);
      expect(response.body.message).toBe('Only Scheduled flights can be edited; this flight is Departed');
    });

    it('returns 409 Departed for a Scheduled flight whose departure time has passed, before the departure job runs (FLT-30)', async () => {
      const overdue = await flight({
        departureTime: new Date('2020-01-01T08:00:00Z'), arrivalTime: new Date('2020-01-01T12:00:00Z'), departureLocalDate: '2020-01-01',
      });
      const response = await patchFlight(overdue.id, { arrivalTime: '2030-12-01T19:00' }, msModerator).expect(409);
      expect(response.body.message).toBe('Only Scheduled flights can be edited; this flight is Departed');
      expect((await flights.findById(overdue.id).lean())!.arrivalTime).toEqual(new Date('2020-01-01T12:00:00Z'));
    });

    it('rejects moving onto a local date that already has the same flight number with 409', async () => {
      await flight({ departureTime: new Date('2030-12-02T12:30:00Z'), arrivalTime: new Date('2030-12-02T18:45:00Z'), departureLocalDate: '2030-12-02' });
      const created = await flight();
      const response = await patchFlight(created.id, { departureTime: '2030-12-02T10:00', arrivalTime: '2030-12-02T15:00' }, msModerator).expect(409);
      expect(response.body.message).toEqual(['Your airline already has this flight number departing on 2030-12-02 (departure airport local date)']);
    });
  });

  describe('PATCH /api/flights/:id/cabins/:cabinId', () => {
    it('updates price and seat count and returns inventory counters', async () => {
      const created = await flight();
      const cabinId = created.cabins[0]._id.toString();
      const response = await patchCabin(created.id, cabinId, { price: 47500, totalSeats: 120 }, msModerator).expect(200);
      expect(response.body).toEqual({
        flightId: created.id,
        cabin: { id: cabinId, type: 'Economy', totalSeats: 120, price: 47500, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23, bookedSeats: 0, heldSeats: 0 },
      });
      expect(await notifications.countDocuments()).toBe(0);
    });

    it('leaves the agreed totals of existing bookings unchanged when the price changes (FLT-05)', async () => {
      const bookings = models[FlightBooking.name] as Model<FlightBooking>;
      await bookings.deleteMany({});
      const created = await flight();
      const cabin = created.cabins[0];
      const passenger = (firstName: string) => ({ firstName, lastName: 'Traveller', email: `${firstName}@example.com`, extraBags: 0 });
      await flights.updateOne({ _id: created.id }, { $set: { 'cabins.0.bookedSeats': 2, 'cabins.0.heldSeats': 1 } });
      const confirmed = await bookings.create({
        userId: new Types.ObjectId(), flightId: created._id, cabinId: cabin._id, seats: 2, status: FlightBookingStatus.Confirmed,
        passengers: [passenger('Amira'), passenger('Omar')], totalAmount: { value: cabin.price * 2, currency: 'EGP' },
      });
      const pending = await bookings.create({
        userId: new Types.ObjectId(), flightId: created._id, cabinId: cabin._id, seats: 1, status: FlightBookingStatus.PendingPayment,
        passengers: [passenger('Lina')], totalAmount: { value: cabin.price, currency: 'EGP' }, holdExpiresAt: new Date(Date.now() + 600_000),
      });

      const response = await patchCabin(created.id, cabin._id.toString(), { price: cabin.price + 10000 }, msModerator).expect(200);

      // The cabin offers the new price to new bookings; existing bookings keep the totals snapshotted when they were made.
      expect(response.body.cabin).toMatchObject({ price: cabin.price + 10000, bookedSeats: 2, heldSeats: 1 });
      const after = await bookings.find({ _id: { $in: [confirmed._id, pending._id] } }).sort({ seats: -1 }).lean();
      expect(after.map((booking) => [booking.status, booking.totalAmount])).toEqual([
        [FlightBookingStatus.Confirmed, { value: cabin.price * 2, currency: 'EGP' }],
        [FlightBookingStatus.PendingPayment, { value: cabin.price, currency: 'EGP' }],
      ]);
      expect(await notifications.countDocuments()).toBe(0);
      await bookings.deleteMany({});
    });

    it('rejects a reduction below booked plus held with 409 and accepts the exact limit', async () => {
      const created = await flight();
      const cabinId = created.cabins[0]._id.toString();
      await flights.updateOne({ _id: created.id }, { $set: { 'cabins.0.bookedSeats': 20, 'cabins.0.heldSeats': 5 } });
      const response = await patchCabin(created.id, cabinId, { totalSeats: 24 }, msModerator).expect(409);
      expect(response.body.message).toEqual(['totalSeats cannot be lower than the 25 seats already booked or held (20 booked, 5 held)']);
      await patchCabin(created.id, cabinId, { totalSeats: 25 }, msModerator).expect(200);
    });

    it.each([
      ['zero seats', { totalSeats: 0 }, 'totalSeats'],
      ['fractional seats', { totalSeats: 1.5 }, 'totalSeats'],
      ['seats as a string', { totalSeats: '120' }, 'totalSeats'],
      ['zero price', { price: 0 }, 'price'],
      ['negative price', { price: -5 }, 'price'],
      ['non-editable category', { type: 'Business' }, 'type'],
      ['non-editable baggage allowance', { freeBaggageAllowance: 2 }, 'freeBaggageAllowance'],
      ['client currency', { price: 100, currency: 'USD' }, 'currency'],
      ['empty body', {}, 'body'],
    ])('rejects %s with a field-level 400', async (_case, body, field) => {
      const created = await flight();
      const response = await patchCabin(created.id, created.cabins[0]._id.toString(), body, msModerator).expect(400);
      expect(response.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
      expect((await flights.findById(created.id).lean())!.cabins[0]).toMatchObject({ totalSeats: 100, price: 45050 });
    });

    it('returns 401, 403, 404, and 409 as appropriate', async () => {
      const created = await flight();
      const cabinId = created.cabins[0]._id.toString();
      await patchCabin(created.id, cabinId, { price: 1 }).expect(401);
      await patchCabin(created.id, cabinId, { price: 1 }, await login(UserRole.Administrator)).expect(403);
      await patchCabin(new Types.ObjectId().toString(), cabinId, { price: 1 }, msModerator).expect(404);
      await patchCabin(created.id, new Types.ObjectId().toString(), { price: 1 }, msModerator).expect(404);
      const cancelled = await flight({ flightNumber: 'MS7', status: FlightStatus.Cancelled });
      await patchCabin(cancelled.id, cancelled.cabins[0]._id.toString(), { price: 1 }, msModerator).expect(409);
    });
  });
});
