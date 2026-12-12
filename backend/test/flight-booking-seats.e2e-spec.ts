import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { ProviderStatus } from '../src/common/provider-status';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';
import { Airline, AirlineSchema } from '../src/modules/airlines/schemas/airline.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService, AuthenticatedUser } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { FlightBookingSeatsController } from '../src/modules/flight-bookings/flight-booking-seats.controller';
import { FlightBookingSeatsService } from '../src/modules/flight-bookings/flight-booking-seats.service';
import { FlightBookingStatus } from '../src/modules/flight-bookings/flight-booking-status';
import { FlightBooking, FlightBookingDocument, FlightBookingSchema } from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { CabinType } from '../src/modules/flights/cabin-type';
import { FLIGHT_CLOCK } from '../src/modules/flights/flight-clock';
import { FlightSeatsController } from '../src/modules/flights/flight-seats.controller';
import { FlightSeatsService } from '../src/modules/flights/flight-seats.service';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { Flight, FlightDocument, FlightSchema } from '../src/modules/flights/schemas/flight.schema';
import { FlightSeatAssignment, FlightSeatAssignmentSchema } from '../src/modules/flights/schemas/flight-seat-assignment.schema';

jest.setTimeout(180_000);

const NOW = new Date('2030-12-01T10:00:00.000Z');
const HOLD_ENDS = new Date(NOW.getTime() + 10 * 60 * 1000);

describe('PATCH /api/flight-bookings/:id/seat (e2e, FLT-28)', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let bookings: Model<FlightBooking>;
  let assignments: Model<FlightSeatAssignment>;
  let app: INestApplication<App>;
  const sessions = new Map<string, AuthenticatedUser>();

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    connection = await mongoose.createConnection(replSet.getUri(), { dbName: 'wayora-booking-seats-e2e' }).asPromise();
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    bookings = connection.model(FlightBooking.name, FlightBookingSchema) as unknown as Model<FlightBooking>;
    assignments = connection.model(FlightSeatAssignment.name, FlightSeatAssignmentSchema) as unknown as Model<FlightSeatAssignment>;
    // Transactions cannot create collections implicitly on every server version.
    await Promise.all([flights, airlines, bookings, assignments].map((model) => (model as Model<unknown>).createCollection()));
    await assignments.createIndexes();

    const models: Record<string, unknown> = {
      [Flight.name]: flights, [Airline.name]: airlines, [FlightBooking.name]: bookings, [FlightSeatAssignment.name]: assignments,
    };
    const fixture = await Test.createTestingModule({
      controllers: [FlightBookingSeatsController, FlightSeatsController],
      providers: [
        FlightBookingSeatsService,
        FlightSeatsService,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        { provide: FLIGHT_CLOCK, useValue: { now: () => NOW } },
        ...Object.entries(models).map(([name, model]) => ({ provide: getModelToken(name), useValue: model })),
        {
          provide: AuthSessionService,
          useValue: {
            authenticateAccessToken: async (token: string) => {
              const user = sessions.get(token);
              if (!user) throw new UnauthorizedException('Invalid or expired session');
              return user;
            },
          },
        },
      ],
    }).compile();

    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true, transform: true, forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true }, exceptionFactory: validationExceptionFactory,
    }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  beforeEach(async () => {
    sessions.clear();
    await Promise.all([flights, airlines, bookings, assignments].map((model) => (model as Model<unknown>).deleteMany({})));
  });

  afterAll(async () => {
    await app?.close();
    await connection?.close();
    await replSet?.stop();
  });

  /** A signed-in user; returns the cookie and the user ID. */
  function login(role = UserRole.RegisteredUser) {
    const id = new Types.ObjectId().toString();
    sessions.set(`token-${id}`, { id, name: role, email: `${id}@example.com`, role, mustChangePassword: false });
    return { cookie: `access_token=token-${id}`, id };
  }

  async function flight(overrides: Record<string, unknown> = {}, airlineStatus = ProviderStatus.Active): Promise<FlightDocument> {
    const airline = await airlines.create({
      name: 'EgyptAir', code: `M${await airlines.countDocuments()}`, status: airlineStatus, logo: { assetId: 'a', url: 'http://x/ms.png' },
    });
    return flights.create({
      flightNumber: `${airline.code}777`, airlineId: airline._id, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-05T10:00:00.000Z'), arrivalTime: new Date('2030-12-05T15:00:00.000Z'),
      departureLocalDate: '2030-12-05', status: FlightStatus.Scheduled,
      cabins: [
        { type: CabinType.Economy, totalSeats: 12, bookedSeats: 0, heldSeats: 4, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
        { type: CabinType.Business, totalSeats: 4, bookedSeats: 0, heldSeats: 1, price: 90000, currency: 'EGP', freeBaggageAllowance: 2, maxBaggageWeightKg: 32 },
      ],
      ...overrides,
    });
  }

  /** A booking of `userId` in the flight's cabin `cabinIndex` (0 = Economy), with `passengers` passengers. */
  async function booking(
    target: FlightDocument,
    userId: string,
    { status = FlightBookingStatus.PendingPayment, holdExpiresAt = HOLD_ENDS as Date | null, passengers = 1, cabinIndex = 0 } = {},
  ): Promise<FlightBookingDocument> {
    return bookings.create({
      userId: new Types.ObjectId(userId), flightId: target._id, cabinId: target.cabins[cabinIndex]._id, seats: passengers, status,
      passengers: Array.from({ length: passengers }, (_, index) => ({
        firstName: `Passenger${index + 1}`, lastName: 'Test', email: `p${index + 1}@example.com`, extraBags: 0,
      })),
      totalAmount: { value: 45050 * passengers, currency: 'EGP' },
      holdExpiresAt: status === FlightBookingStatus.PendingPayment ? holdExpiresAt : null,
    });
  }

  const select = (bookingId: string, body: Record<string, unknown>, cookie?: string) => {
    const call = request(app.getHttpServer()).patch(`/api/flight-bookings/${bookingId}/seat`).send(body);
    return cookie ? call.set('Cookie', cookie) : call;
  };
  const seatMap = async (flightId: string, cabinIndex = 0) => {
    const response = await request(app.getHttpServer()).get(`/api/flights/${flightId}/seats`).expect(200);
    return Object.fromEntries(
      (response.body.cabins[cabinIndex].seats as { seatId: string; available: boolean }[]).map((seat) => [seat.seatId, seat.available]),
    );
  };
  const passengerId = (doc: FlightBookingDocument, index = 0) => doc.passengers[index]._id.toString();

  describe('selecting a seat', () => {
    it('gives every booking passenger an _id (FLT-19 schema) to select seats with', async () => {
      const user = login();
      const created = await booking(await flight(), user.id, { passengers: 2 });
      expect(created.passengers.map((passenger) => passenger._id)).toEqual([expect.any(Types.ObjectId), expect.any(Types.ObjectId)]);
      expect(created.toJSON().passengers[0]).toHaveProperty('_id');
    });

    it('assigns an available seat to the passenger of the own booking and marks it taken in the seat map', async () => {
      const user = login();
      const target = await flight();
      const own = await booking(target, user.id, { passengers: 2 });

      const response = await select(own.id, { passengerId: passengerId(own, 1), seatId: '2C' }, user.cookie).expect(200);

      expect(response.body).toEqual({
        bookingId: own.id, direction: 'outbound', passengerId: passengerId(own, 1), flightId: target.id, cabinId: target.cabins[0]._id.toString(), seatId: '2C',
      });
      const stored = await assignments.find().lean();
      expect(stored).toEqual([expect.objectContaining({
        flightId: target._id, cabinId: target.cabins[0]._id, seatId: '2C', bookingId: own._id, passengerId: own.passengers[1]._id, assignedAt: NOW,
      })]);
      const seats = await seatMap(target.id);
      expect(seats['2C']).toBe(false);
      expect(seats['2B']).toBe(true);
    });

    it('lets a round-trip passenger select a different seat on each segment', async () => {
      const user = login();
      const outbound = await flight();
      const inbound = await flight({ flightNumber: 'RETURN777', departureTime: new Date('2030-12-10T10:00:00.000Z'), arrivalTime: new Date('2030-12-10T15:00:00.000Z'), departureLocalDate: '2030-12-10' });
      const own = await booking(outbound, user.id, { status: FlightBookingStatus.Confirmed });
      await bookings.updateOne({ _id: own._id }, { $set: { tripType: 'round-trip', returnFlightId: inbound._id, returnCabinId: inbound.cabins[0]._id } });

      const out = await select(own.id, { passengerId: passengerId(own), seatId: '1A', direction: 'outbound' }, user.cookie).expect(200);
      const back = await select(own.id, { passengerId: passengerId(own), seatId: '2B', direction: 'return' }, user.cookie).expect(200);
      await select(own.id, { passengerId: passengerId(own), seatId: '2C', direction: 'outbound' }, user.cookie).expect(200);

      expect(out.body).toMatchObject({ direction: 'outbound', flightId: outbound.id, seatId: '1A' });
      expect(back.body).toMatchObject({ direction: 'return', flightId: inbound.id, seatId: '2B' });
      expect(await assignments.countDocuments({ bookingId: own._id, passengerId: own.passengers[0]._id })).toBe(2);
      expect(await assignments.find({ bookingId: own._id, passengerId: own.passengers[0]._id }).sort({ flightId: 1 }).lean()).toEqual(expect.arrayContaining([
        expect.objectContaining({ flightId: outbound._id, seatId: '2C' }),
        expect.objectContaining({ flightId: inbound._id, seatId: '2B' }),
      ]));
    });

    it('allows Confirmed bookings, and seats with the same ID in different cabins', async () => {
      const user = login();
      const target = await flight();
      const economy = await booking(target, user.id, { status: FlightBookingStatus.Confirmed });
      const business = await booking(target, user.id, { status: FlightBookingStatus.Confirmed, cabinIndex: 1 });

      await select(economy.id, { passengerId: passengerId(economy), seatId: '1A' }, user.cookie).expect(200);
      await select(business.id, { passengerId: passengerId(business), seatId: '1A' }, user.cookie).expect(200);
      expect(await assignments.countDocuments({ seatId: '1A' })).toBe(2);
    });

    it('changes a seat by releasing the old one in the same step, and treats re-selecting it as a no-op', async () => {
      const user = login();
      const target = await flight();
      const own = await booking(target, user.id);
      await select(own.id, { passengerId: passengerId(own), seatId: '1A' }, user.cookie).expect(200);

      await select(own.id, { passengerId: passengerId(own), seatId: '2F' }, user.cookie).expect(200);
      await select(own.id, { passengerId: passengerId(own), seatId: '2F' }, user.cookie).expect(200);

      expect(await assignments.find({}, { _id: 0, seatId: 1 }).lean()).toEqual([{ seatId: '2F' }]);
      const seats = await seatMap(target.id);
      expect([seats['1A'], seats['2F']]).toEqual([true, false]);
    });

    it('keeps the old seat when the change fails because the new seat is taken', async () => {
      const [user, other] = [login(), login()];
      const target = await flight();
      const own = await booking(target, user.id);
      const theirs = await booking(target, other.id);
      await select(own.id, { passengerId: passengerId(own), seatId: '1A' }, user.cookie).expect(200);
      await select(theirs.id, { passengerId: passengerId(theirs), seatId: '1B' }, other.cookie).expect(200);

      await select(own.id, { passengerId: passengerId(own), seatId: '1B' }, user.cookie).expect(409);

      expect(await assignments.findOne({ bookingId: own._id }).lean()).toMatchObject({ seatId: '1A' });
    });
  });

  describe('invalid selections', () => {
    it('rejects malformed input with field-level 400 errors', async () => {
      const user = login();
      const own = await booking(await flight(), user.id);

      const response = await select(own.id, { passengerId: 'nope', seatId: '01A', extra: true }, user.cookie).expect(400);

      const fields = (response.body.error as { field: string }[]).map((entry) => entry.field).sort();
      expect(fields).toEqual(['extra', 'passengerId', 'seatId']);
    });

    it('rejects an unsupported segment direction and a return selection on a one-way booking', async () => {
      const user = login();
      const own = await booking(await flight(), user.id);

      const invalid = await select(own.id, { passengerId: passengerId(own), seatId: '1A', direction: 'inbound' }, user.cookie).expect(400);
      expect(invalid.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'direction' })]));
      await select(own.id, { passengerId: passengerId(own), seatId: '1A', direction: 'return' }, user.cookie).expect(404);
      expect(await assignments.countDocuments()).toBe(0);
    });

    // Economy has 12 seats (1A-2F), Business 4 (1A, 1C, 1D, 1F).
    it.each([
      ['beyond the seat count', 0, '3A'],
      ['with a letter the booking cabin does not have (an Economy seat on a Business booking)', 1, '1B'],
      ['that exists only in another cabin (Economy 2A on a Business booking)', 1, '2A'],
    ])('rejects a seat %s with 404 on seatId', async (_case, cabinIndex, seatId) => {
      const user = login();
      const own = await booking(await flight(), user.id, { cabinIndex });

      const response = await select(own.id, { passengerId: passengerId(own), seatId }, user.cookie).expect(404);

      expect(response.body.error).toEqual([{ field: 'seatId', messages: [expect.stringContaining(`Seat ${seatId} does not exist`)] }]);
      expect(await assignments.countDocuments()).toBe(0);
    });

    it('rejects a passenger who is not on the booking with 404 on passengerId', async () => {
      const user = login();
      const target = await flight();
      const own = await booking(target, user.id);
      const another = await booking(target, user.id);

      for (const id of [new Types.ObjectId().toString(), passengerId(another)]) {
        const response = await select(own.id, { passengerId: id, seatId: '1A' }, user.cookie).expect(404);
        expect(response.body.error).toEqual([{ field: 'passengerId', messages: ['Passenger not found on this booking'] }]);
      }
    });

    it.each([
      [FlightBookingStatus.Cancelled, null, 'this booking is Cancelled'],
      [FlightBookingStatus.Expired, null, 'this booking is Expired'],
      [FlightBookingStatus.Completed, null, 'this booking is Completed'],
      [FlightBookingStatus.PendingPayment, NOW, 'payment hold has expired'],
    ])('rejects a %s booking (hold ends %s) with 409', async (status, holdExpiresAt, message) => {
      const user = login();
      const own = await booking(await flight(), user.id, { status, holdExpiresAt });

      const response = await select(own.id, { passengerId: passengerId(own), seatId: '1A' }, user.cookie).expect(409);

      expect(JSON.stringify(response.body)).toContain(message);
      expect(await assignments.countDocuments()).toBe(0);
    });

    it.each([
      ['Cancelled', { status: FlightStatus.Cancelled }, 'this flight is Cancelled'],
      ['Departed', { status: FlightStatus.Departed }, 'this flight is Departed'],
      ['overdue (departure reached, job not run)', { departureTime: NOW, arrivalTime: new Date('2030-12-01T15:00:00.000Z'), departureLocalDate: '2030-12-01' }, 'this flight is Departed'],
    ])('rejects a selection on a %s flight with 409', async (_case, overrides, message) => {
      const user = login();
      const own = await booking(await flight(overrides), user.id, { status: FlightBookingStatus.Confirmed });

      const response = await select(own.id, { passengerId: passengerId(own), seatId: '1A' }, user.cookie).expect(409);

      expect(JSON.stringify(response.body)).toContain(message);
    });

    it('rejects flights of deactivated airlines with 409', async () => {
      const user = login();
      const own = await booking(await flight({}, ProviderStatus.Deactivated), user.id);
      await select(own.id, { passengerId: passengerId(own), seatId: '1A' }, user.cookie).expect(409);
    });
  });

  describe('access', () => {
    it('requires sign-in (401), a registered user (403) and the own booking (403); unknown bookings are 404', async () => {
      const [owner, other] = [login(), login()];
      const moderator = login(UserRole.AirlineModerator);
      const own = await booking(await flight(), owner.id);
      const body = { passengerId: passengerId(own), seatId: '1A' };

      await select(own.id, body).expect(401);
      await select(own.id, body, moderator.cookie).expect(403);
      const response = await select(own.id, body, other.cookie).expect(403);
      expect(response.body.message).toContain('your own bookings');
      await select(new Types.ObjectId().toString(), body, owner.cookie).expect(404);
      await select('not-an-id', body, owner.cookie).expect(404);
      expect(await assignments.countDocuments()).toBe(0);
    });
  });

  describe('availability at submission time', () => {
    it('rejects a seat held by another active booking with 409, without saying who holds it', async () => {
      const [user, other] = [login(), login()];
      const target = await flight();
      const theirs = await booking(target, other.id, { status: FlightBookingStatus.Confirmed });
      const own = await booking(target, user.id);
      await select(theirs.id, { passengerId: passengerId(theirs), seatId: '2A' }, other.cookie).expect(200);

      const response = await select(own.id, { passengerId: passengerId(own), seatId: '2A' }, user.cookie).expect(409);

      expect(response.body.error).toEqual([{ field: 'seatId', messages: ['Seat 2A is no longer available'] }]);
      expect(JSON.stringify(response.body)).not.toContain(theirs.id);
    });

    it('lets exactly one of two concurrent requests for the same seat succeed', async () => {
      const users = [login(), login(), login(), login()];
      const target = await flight();
      const own = await Promise.all(users.map((user) => booking(target, user.id)));

      const responses = await Promise.all(
        own.map((doc, index) => select(doc.id, { passengerId: passengerId(doc), seatId: '1C' }, users[index].cookie)),
      );

      expect(responses.map((response) => response.status).sort()).toEqual([200, 409, 409, 409]);
      expect(await assignments.countDocuments({ seatId: '1C' })).toBe(1);
    });

    it('never leaves a passenger with two seats when the same passenger changes seats concurrently', async () => {
      const user = login();
      const target = await flight();
      const own = await booking(target, user.id);

      const responses = await Promise.all(['1A', '1B', '1C', '1D'].map((seatId) =>
        select(own.id, { passengerId: passengerId(own), seatId }, user.cookie)));

      expect(responses.some((response) => response.status === 200)).toBe(true);
      responses.forEach((response) => expect([200, 409]).toContain(response.status));
      expect(await assignments.countDocuments({ bookingId: own._id })).toBe(1);
    });
  });

  describe('release (status-based)', () => {
    it.each([
      ['its hold expired', { holdExpiresAt: NOW }],
      ['it was cancelled', { status: FlightBookingStatus.Cancelled }],
      ['it expired', { status: FlightBookingStatus.Expired }],
    ])('frees a seat once the holding booking is inactive (%s) and lets another passenger take it', async (_case, change) => {
      const [first, second] = [login(), login()];
      const target = await flight();
      const old = await booking(target, first.id);
      await select(old.id, { passengerId: passengerId(old), seatId: '2F' }, first.cookie).expect(200);
      await bookings.updateOne({ _id: old._id }, { $set: change });
      expect((await seatMap(target.id))['2F']).toBe(true);

      const fresh = await booking(target, second.id);
      await select(fresh.id, { passengerId: passengerId(fresh), seatId: '2F' }, second.cookie).expect(200);

      expect(await assignments.find({}, { _id: 0, bookingId: 1 }).lean()).toEqual([{ bookingId: fresh._id }]);
    });

    it('rejects a seat removed by a seat-count change made after the seat map was loaded', async () => {
      const user = login();
      const target = await flight();
      const own = await booking(target, user.id);
      await flights.updateOne({ _id: target._id }, { $set: { 'cabins.0.totalSeats': 6 } });

      const response = await select(own.id, { passengerId: passengerId(own), seatId: '2A' }, user.cookie).expect(404);
      expect(response.body.error[0].field).toBe('seatId');
    });
  });
});
