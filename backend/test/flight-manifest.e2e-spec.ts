import { BadRequestException, INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { ProviderStatus } from '../src/common/provider-status';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';
import { Airline, AirlineSchema } from '../src/modules/airlines/schemas/airline.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService, AuthenticatedUser } from '../src/modules/auth/auth-session.service';
import { User, UserRole, UserSchema } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { FlightBookingStatus } from '../src/modules/flight-bookings/flight-booking-status';
import { FlightBooking, FlightBookingDocument, FlightBookingSchema } from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { CabinType } from '../src/modules/flights/cabin-type';
import { FLIGHT_CLOCK } from '../src/modules/flights/flight-clock';
import { FlightManifestController } from '../src/modules/flights/flight-manifest.controller';
import { FlightManifestService } from '../src/modules/flights/flight-manifest.service';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { FlightsService } from '../src/modules/flights/flights.service';
import { TripType } from '../src/modules/flights/round-trip';
import { Flight, FlightDocument, FlightSchema } from '../src/modules/flights/schemas/flight.schema';
import { FlightSeatAssignment, FlightSeatAssignmentSchema } from '../src/modules/flights/schemas/flight-seat-assignment.schema';

jest.setTimeout(120_000);

const NOW = new Date('2030-12-01T10:00:00.000Z');
const HEADER = 'Booking reference,Last name,First name,Cabin,Seat,Booking status,Segment';
const BOM = '﻿';
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A distinct valid booking reference per fixture: `REF` + the counter in base 32. */
function reference(counter: number): string {
  let code = '';
  for (let rest = counter; code.length < 5; rest = Math.floor(rest / 32)) code = ALPHABET[rest % 32] + code;
  return `REF${code}`;
}

describe('Airline booking list and passenger export (e2e, FLT-29)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let users: Model<User>;
  let bookings: Model<FlightBooking>;
  let assignments: Model<FlightSeatAssignment>;
  let app: INestApplication<App>;
  const sessions = new Map<string, AuthenticatedUser>();
  /** Seeded IANA zones by IATA code, as AirportReferenceService.requireAirports would return them (GEN-06). */
  const zones = new Map<string, string>();
  let ms: Types.ObjectId;
  let ba: Types.ObjectId;
  let msModerator: string;
  let referenceCounter = 0;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-manifest-e2e' }).asPromise();
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    bookings = connection.model(FlightBooking.name, FlightBookingSchema) as unknown as Model<FlightBooking>;
    assignments = connection.model(FlightSeatAssignment.name, FlightSeatAssignmentSchema) as unknown as Model<FlightSeatAssignment>;
    await Promise.all([bookings.createIndexes(), assignments.createIndexes()]);

    const models: Record<string, unknown> = {
      [Flight.name]: flights, [Airline.name]: airlines, [User.name]: users,
      [FlightBooking.name]: bookings, [FlightSeatAssignment.name]: assignments,
    };
    const fixture = await Test.createTestingModule({
      controllers: [FlightManifestController],
      providers: [
        FlightManifestService,
        FlightsService,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        {
          provide: AirportReferenceService,
          useValue: {
            requireAirports: async (references: Record<string, string>) => {
              const unknown = Object.keys(references).filter((field) => !zones.has(references[field]));
              if (unknown.length > 0) throw new BadRequestException({ message: ['unknown airport'], errors: unknown.map((field) => ({ field, messages: ['unknown'] })) });
              return Object.fromEntries(Object.entries(references).map(([field, code]) => [field, { iata_code: code, time_zone: zones.get(code) }]));
            },
          },
        },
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
    zones.clear();
    zones.set('CAI', 'Africa/Cairo').set('LHR', 'Europe/London').set('JFK', 'America/New_York');
    await Promise.all([flights, airlines, users, bookings, assignments].map((model) => (model as Model<unknown>).deleteMany({})));
    ms = (await airlines.create({ name: 'EgyptAir', code: 'MS', status: ProviderStatus.Active, logo: { assetId: 'a', url: 'http://x/ms.png' } }))._id;
    ba = (await airlines.create({ name: 'British Airways', code: 'BA', status: ProviderStatus.Active, logo: { assetId: 'b', url: 'http://x/ba.png' } }))._id;
    msModerator = await login(UserRole.AirlineModerator, ms);
  });

  afterAll(async () => {
    await app?.close();
    await connection?.close();
    await mongo?.stop();
  });

  async function login(role: UserRole, assignedProviderId: Types.ObjectId | null = null): Promise<string> {
    const user = await users.create({
      name: role, email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash', role,
      termsAndPrivacyConsent: true, assignedProviderId,
    });
    sessions.set(`token-${user.id}`, { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false });
    return `access_token=token-${user.id}`;
  }

  /** Economy 10 seats (4 booked, 3 held of which 2 expired), Business 4 (1 booked), First 4 (no bookings). */
  async function flight(overrides: Record<string, unknown> = {}): Promise<FlightDocument> {
    return flights.create({
      flightNumber: 'MS985', airlineId: ms, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-05T10:00:00.000Z'), arrivalTime: new Date('2030-12-05T15:00:00.000Z'),
      departureLocalDate: '2030-12-05', status: FlightStatus.Scheduled,
      cabins: [
        { type: CabinType.Economy, totalSeats: 10, bookedSeats: 4, heldSeats: 3, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
        { type: CabinType.Business, totalSeats: 4, bookedSeats: 1, heldSeats: 0, price: 90000, currency: 'EGP', freeBaggageAllowance: 2, maxBaggageWeightKg: 32 },
        { type: CabinType.First, totalSeats: 4, bookedSeats: 0, heldSeats: 0, price: 150000, currency: 'EGP', freeBaggageAllowance: 3, maxBaggageWeightKg: 32 },
      ],
      ...overrides,
    });
  }

  async function booking(
    target: FlightDocument,
    status: FlightBookingStatus,
    names: [string, string][],
    extra: Record<string, unknown> = {},
  ): Promise<FlightBookingDocument> {
    referenceCounter += 1;
    return bookings.create({
      bookingReference: reference(referenceCounter),
      userId: new Types.ObjectId(), flightId: target._id, cabinId: target.cabins[0]._id, seats: names.length, status,
      passengers: names.map(([firstName, lastName], index) => ({ firstName, lastName, email: `secret${index}@example.com`, extraBags: 0 })),
      totalAmount: { value: 45050 * names.length, currency: 'EGP' },
      holdExpiresAt: status === FlightBookingStatus.PendingPayment ? new Date(NOW.getTime() + 60_000) : null,
      cancelledAt: status === FlightBookingStatus.Cancelled ? NOW : null,
      ...extra,
    });
  }

  /** The standard flight with every kind of booking, plus noise on another flight. */
  async function populated() {
    const target = await flight();
    const other = await flight({ flightNumber: 'MS986', departureLocalDate: '2030-12-06', departureTime: new Date('2030-12-06T10:00:00.000Z'), arrivalTime: new Date('2030-12-06T15:00:00.000Z') });
    const confirmed = await booking(target, FlightBookingStatus.Confirmed, [['Amira', 'Hassan'], ['Omar', 'Hassan']]);
    const cancelled = await booking(target, FlightBookingStatus.Cancelled, [['Lina', 'Cancelled']]);
    const completed = await booking(target, FlightBookingStatus.Completed, [['Karim', 'Completed']]);
    await booking(target, FlightBookingStatus.PendingPayment, [['Paula', 'Pending']]);
    await booking(target, FlightBookingStatus.PendingPayment, [['Ex', 'Pired'], ['Ex2', 'Pired']], { holdExpiresAt: new Date(NOW.getTime() - 1) });
    await booking(target, FlightBookingStatus.Expired, [['Eve', 'Expired']]);
    const lateConfirmed = await booking(target, FlightBookingStatus.Confirmed, [['Sara', 'Late']]);
    const roundTrip = await booking(other, FlightBookingStatus.Confirmed, [['Rami', 'Return']], {
      tripType: TripType.RoundTrip, returnFlightId: target._id, returnCabinId: target.cabins[1]._id,
    });
    await booking(other, FlightBookingStatus.Confirmed, [['Not', 'ThisFlight']]);
    await assignments.create({
      flightId: target._id, cabinId: target.cabins[0]._id, seatId: '1A', bookingId: confirmed._id, passengerId: confirmed.passengers[1]._id, assignedAt: NOW,
    });
    return { target, other, confirmed, cancelled, completed, lateConfirmed, roundTrip };
  }

  const list = (flightId: string, cookie?: string, query = '') => {
    const call = request(app.getHttpServer()).get(`/api/flights/${flightId}/bookings${query}`);
    return cookie ? call.set('Cookie', cookie) : call;
  };
  const exportCsv = (flightId: string, cookie?: string) => {
    const call = request(app.getHttpServer())
      .get(`/api/flights/${flightId}/passengers/export`)
      .buffer(true)
      .parse((response, callback) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => callback(null, Buffer.concat(chunks).toString('utf8')));
      });
    return cookie ? call.set('Cookie', cookie) : call;
  };
  const csvLines = (body: string) => body.replace(BOM, '').split('\r\n').slice(0, -1);

  describe('authorization (both endpoints)', () => {
    it('lets the airline moderator list and export their own flight', async () => {
      const { target } = await populated();
      await list(target.id, msModerator).expect(200);
      await exportCsv(target.id, msModerator).expect(200);
    });

    it('rejects guests (401), and registered users, hotel moderators and administrators (403)', async () => {
      const target = await flight();
      const cookies = await Promise.all([login(UserRole.RegisteredUser), login(UserRole.HotelModerator), login(UserRole.Administrator)]);
      for (const call of [list, exportCsv]) {
        await call(target.id).expect(401);
        for (const cookie of cookies) await call(target.id, cookie).expect(403);
      }
    });

    it("returns 404 for another airline's flight, unknown and malformed IDs, identically on both endpoints", async () => {
      const { target } = await populated();
      const baModerator = await login(UserRole.AirlineModerator, ba);
      for (const call of [list, exportCsv]) {
        const other = await call(target.id, baModerator).expect(404);
        const unknown = await call(new Types.ObjectId().toString(), msModerator).expect(404);
        await call('not-an-id', msModerator).expect(404);
        const message = (body: unknown) => (typeof body === 'string' ? JSON.parse(body) : body).message;
        expect(message(other.body)).toBe('Flight not found');
        expect(message(unknown.body)).toBe('Flight not found');
      }
    });

    it('rejects moderators without an airline or of a deactivated airline (403)', async () => {
      const target = await flight();
      const unassigned = await login(UserRole.AirlineModerator);
      await airlines.updateOne({ _id: ba }, { $set: { status: ProviderStatus.Deactivated } });
      const deactivated = await login(UserRole.AirlineModerator, ba);
      for (const call of [list, exportCsv]) {
        await call(target.id, unassigned).expect(403);
        await call(target.id, deactivated).expect(403);
      }
    });
  });

  describe('GET /api/flights/:id/bookings', () => {
    it('lists Confirmed, Cancelled and Completed bookings of this flight with reference, names, cabin, seats and status', async () => {
      const { target, confirmed, cancelled, completed, lateConfirmed, roundTrip } = await populated();

      const response = await list(target.id, msModerator).expect(200);

      expect(response.body).toMatchObject({ total: 5, page: 1, limit: 10, totalPages: 1, filters: { status: null } });
      expect(response.body.flight).toEqual({
        flightId: target.id, flightNumber: 'MS985', departureAirport: 'CAI', arrivalAirport: 'LHR',
        departureTime: '2030-12-05T10:00:00.000Z', departureLocalDate: '2030-12-05', status: FlightStatus.Scheduled,
        schedule: {
          departure: { utc: '2030-12-05T10:00:00Z', local: '2030-12-05T12:00:00+02:00', timeZone: 'Africa/Cairo' },
          arrival: { utc: '2030-12-05T15:00:00Z', local: '2030-12-05T15:00:00+00:00', timeZone: 'Europe/London' },
          durationMinutes: 300,
        },
      });
      const items = response.body.items as Record<string, any>[];
      expect(items.map((item) => item.bookingId)).toEqual([confirmed.id, cancelled.id, completed.id, lateConfirmed.id, roundTrip.id]);
      expect(items[0]).toEqual({
        bookingId: confirmed.id,
        bookingReference: confirmed.bookingReference,
        status: 'Confirmed',
        tripType: 'one-way',
        segment: 'Outbound',
        cabin: { cabinId: target.cabins[0]._id.toString(), type: 'Economy' },
        seats: 2,
        passengers: [
          { passengerId: confirmed.passengers[0]._id.toString(), firstName: 'Amira', lastName: 'Hassan', seatId: null },
          { passengerId: confirmed.passengers[1]._id.toString(), firstName: 'Omar', lastName: 'Hassan', seatId: '1A' },
        ],
        createdAt: expect.any(String),
        cancelledAt: null,
      });
      expect(items[1]).toMatchObject({ status: 'Cancelled', cancelledAt: NOW.toISOString() });
      expect(items[2]).toMatchObject({ status: 'Completed' });
    });

    it('shows the return segment of a round trip with its cabin, and never bookings of other flights', async () => {
      const { target, roundTrip } = await populated();
      const items = (await list(target.id, msModerator).expect(200)).body.items as Record<string, any>[];
      expect(items.find((item) => item.bookingId === roundTrip.id)).toMatchObject({
        tripType: 'round-trip', segment: 'Return', cabin: { cabinId: target.cabins[1]._id.toString(), type: 'Business' },
        passengers: [{ firstName: 'Rami', lastName: 'Return', seatId: null }],
      });
      expect(JSON.stringify(items)).not.toContain('ThisFlight');
      expect(JSON.stringify(items)).not.toMatch(/Pending|Pired|Expired"/);
    });

    it('filters by status and paginates in creation order', async () => {
      const { target, cancelled, lateConfirmed, roundTrip } = await populated();

      const onlyCancelled = await list(target.id, msModerator, '?status=Cancelled').expect(200);
      expect(onlyCancelled.body).toMatchObject({ total: 1, filters: { status: 'Cancelled' } });
      expect(onlyCancelled.body.items.map((item: { bookingId: string }) => item.bookingId)).toEqual([cancelled.id]);

      const page = await list(target.id, msModerator, '?status=Confirmed&page=2&limit=2').expect(200);
      expect(page.body).toMatchObject({ total: 3, page: 2, limit: 2, totalPages: 2 });
      expect(page.body.items.map((item: { bookingId: string }) => item.bookingId)).toEqual([roundTrip.id]);
      const first = await list(target.id, msModerator, '?status=Confirmed&page=1&limit=2').expect(200);
      expect(first.body.items[1].bookingId).toBe(lateConfirmed.id);
    });

    it('rejects statuses that are never listed and invalid paging with field-level 400s', async () => {
      const target = await flight();
      for (const query of ['?status=Pending%20Payment', '?status=Expired', '?limit=51', '?page=0']) {
        const response = await list(target.id, msModerator, query).expect(400);
        expect(response.body.error[0].field).toMatch(/status|limit|page/);
      }
    });

    it('reports seats remaining per cabin from FLT-22 inventory, ignoring expired holds, including cabins without bookings', async () => {
      const { target } = await populated();
      const { cabins } = (await list(target.id, msModerator).expect(200)).body;
      expect(cabins).toEqual([
        // 10 total - 4 booked - (3 held - 2 in an expired hold); the Cancelled booking holds nothing.
        { cabinId: target.cabins[0]._id.toString(), type: 'Economy', totalSeats: 10, bookedSeats: 4, heldSeats: 1, seatsRemaining: 5 },
        { cabinId: target.cabins[1]._id.toString(), type: 'Business', totalSeats: 4, bookedSeats: 1, heldSeats: 0, seatsRemaining: 3 },
        { cabinId: target.cabins[2]._id.toString(), type: 'First', totalSeats: 4, bookedSeats: 0, heldSeats: 0, seatsRemaining: 4 },
      ]);
    });

    it.each([
      ['Cancelled', { status: FlightStatus.Cancelled }, 'Cancelled'],
      ['Departed', { status: FlightStatus.Departed }, 'Departed'],
      ['past departure (job not run)', { departureTime: new Date('2030-11-30T10:00:00.000Z'), arrivalTime: new Date('2030-11-30T15:00:00.000Z') }, 'Departed'],
    ])('keeps bookings of a %s flight viewable and exportable', async (_case, overrides, status) => {
      const target = await flight(overrides);
      await booking(target, FlightBookingStatus.Confirmed, [['Amira', 'Hassan']]);
      const response = await list(target.id, msModerator).expect(200);
      expect(response.body.flight.status).toBe(status);
      expect(response.body.total).toBe(1);
      expect(csvLines((await exportCsv(target.id, msModerator).expect(200)).body)).toHaveLength(2);
    });

    it('shows each airport in its own local time (GEN-06), including a westbound arrival on an earlier local clock', async () => {
      // 23:30 in London on 5 Dec = 23:30Z; 7.5 h later is 07:00Z on 6 Dec = 02:00 on 6 Dec in New York (UTC-5).
      const westbound = await flight({
        flightNumber: 'MS990', departureAirport: 'LHR', arrivalAirport: 'JFK',
        departureTime: new Date('2030-12-05T23:30:00.000Z'), arrivalTime: new Date('2030-12-06T07:00:00.000Z'),
      });

      const response = await list(westbound.id, msModerator).expect(200);

      expect(response.body.flight.schedule).toEqual({
        departure: { utc: '2030-12-05T23:30:00Z', local: '2030-12-05T23:30:00+00:00', timeZone: 'Europe/London' },
        arrival: { utc: '2030-12-06T07:00:00Z', local: '2030-12-06T02:00:00-05:00', timeZone: 'America/New_York' },
        durationMinutes: 450,
      });
    });

    it.each([
      ['an invalid IANA zone', () => zones.set('LHR', 'Mars/Olympus')],
      ['a missing airport record', () => zones.delete('CAI')],
    ])('returns 503 instead of a guessed local time for %s, while the CSV export still works', async (_case, breakZone) => {
      const target = await flight();
      breakZone();

      const response = await list(target.id, msModerator).expect(503);
      expect(JSON.stringify(response.body)).not.toContain('Invalid DateTime');
      await request(app.getHttpServer()).get(`/api/flights/${target.id}/passengers/export`).set('Cookie', msModerator).expect(200);
    });

    it('returns no payment, amount, account or contact data', async () => {
      const { target } = await populated();
      const body = JSON.stringify((await list(target.id, msModerator).expect(200)).body);
      for (const forbidden of ['email', 'secret', 'userId', 'totalAmount', '45050', 'idempotency', 'requestDigest', 'stripe', 'payment']) {
        expect(body.toLowerCase()).not.toContain(forbidden.toLowerCase());
      }
    });
  });

  describe('GET /api/flights/:id/passengers/export', () => {
    it('sends a UTF-8 CSV attachment named after the flight and departure date', async () => {
      const target = await flight();
      const response = await exportCsv(target.id, msModerator).expect(200);
      expect(response.headers['content-type']).toBe('text/csv; charset=utf-8');
      expect(response.headers['content-disposition']).toBe('attachment; filename="passengers-MS985-2030-12-05.csv"');
      expect(response.body).toBe(`${BOM}${HEADER}\r\n`);
    });

    it('exports one row per travelling passenger of this flight only, with the permitted columns, sorted by name', async () => {
      const { confirmed, completed, lateConfirmed, roundTrip, target } = await populated();
      const lines = csvLines((await exportCsv(target.id, msModerator).expect(200)).body);
      expect(lines).toEqual([
        HEADER,
        `${completed.bookingReference},Completed,Karim,Economy,,Completed,Outbound`,
        `${confirmed.bookingReference},Hassan,Amira,Economy,,Confirmed,Outbound`,
        `${confirmed.bookingReference},Hassan,Omar,Economy,1A,Confirmed,Outbound`,
        `${lateConfirmed.bookingReference},Late,Sara,Economy,,Confirmed,Outbound`,
        `${roundTrip.bookingReference},Return,Rami,Business,,Confirmed,Return`,
      ]);
      expect(lines.join('\n')).not.toMatch(/secret|Cancelled|Pending|Pired|Expired|ThisFlight/);
    });

    it('escapes commas, quotes and line breaks, neutralises formulas, and keeps Arabic names intact', async () => {
      const target = await flight();
      const tricky = await booking(target, FlightBookingStatus.Confirmed, [
        ['Ann, Marie', 'Smith'],
        ['The "Rock"', 'Johnson'],
        ['Line\nBreak', 'Multi'],
        ['=HYPERLINK("http://evil")', 'Attack'],
        ['+1', 'Plus'],
        ['-2', 'Minus'],
        ['@SUM(1)', 'At'],
        ['محمد', 'السيد'],
      ]);
      const response = await exportCsv(target.id, msModerator).expect(200);
      const ref = tricky.bookingReference;

      expect(response.body.startsWith(`${BOM}${HEADER}\r\n`)).toBe(true);
      for (const row of [
        `${ref},Smith,"Ann, Marie",Economy,,Confirmed,Outbound\r\n`,
        `${ref},Johnson,"The ""Rock""",Economy,,Confirmed,Outbound\r\n`,
        `${ref},Multi,"Line\nBreak",Economy,,Confirmed,Outbound\r\n`,
        `${ref},Attack,"'=HYPERLINK(""http://evil"")",Economy,,Confirmed,Outbound\r\n`,
        `${ref},Plus,'+1,Economy,,Confirmed,Outbound\r\n`,
        `${ref},Minus,'-2,Economy,,Confirmed,Outbound\r\n`,
        `${ref},At,'@SUM(1),Economy,,Confirmed,Outbound\r\n`,
        `${ref},السيد,محمد,Economy,,Confirmed,Outbound\r\n`,
      ]) {
        expect(response.body).toContain(row);
      }
    });
  });
});
