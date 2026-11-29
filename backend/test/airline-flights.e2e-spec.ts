import { BadRequestException, INestApplication, NotFoundException, ServiceUnavailableException, UnauthorizedException, ValidationPipe } from '@nestjs/common';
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
import { FlightBooking, FlightBookingSchema } from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { AirlineFlightsController } from '../src/modules/flights/airline-flights.controller';
import { AirlineFlightsService } from '../src/modules/flights/airline-flights.service';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { CabinType } from '../src/modules/flights/cabin-type';
import { FLIGHT_CLOCK } from '../src/modules/flights/flight-clock';
import { FlightDetailsController } from '../src/modules/flights/flight-details.controller';
import { FlightDetailsService } from '../src/modules/flights/flight-details.service';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { FlightsModule } from '../src/modules/flights/flights.module';
import { FlightsService } from '../src/modules/flights/flights.service';
import { Flight, FlightDocument, FlightSchema } from '../src/modules/flights/schemas/flight.schema';

jest.setTimeout(120_000);

const NOW = new Date('2030-12-01T10:00:00.000Z');

describe("Airline moderator's own flights (e2e, GET /api/flights/mine, #236)", () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let users: Model<User>;
  let bookings: Model<FlightBooking>;
  let app: INestApplication<App>;
  const sessions = new Map<string, AuthenticatedUser>();
  /** Seeded IANA zones by IATA code, as the airport reference service would return them. */
  const zones = new Map<string, string>();
  let ms: Types.ObjectId;
  let ba: Types.ObjectId;
  let msModerator: string;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-airline-flights-e2e' }).asPromise();
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    bookings = connection.model(FlightBooking.name, FlightBookingSchema) as unknown as Model<FlightBooking>;

    const models: Record<string, unknown> = { [Flight.name]: flights, [Airline.name]: airlines, [User.name]: users, [FlightBooking.name]: bookings };
    const fixture = await Test.createTestingModule({
      // Same relative order as FlightsModule: `mine` must be matched before the public `:id` route.
      controllers: [AirlineFlightsController, FlightDetailsController],
      providers: [
        AirlineFlightsService,
        FlightsService,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        {
          provide: FlightDetailsService,
          useValue: { getPublicFlight: async () => { throw new NotFoundException('Flight not found'); } },
        },
        {
          provide: AirportReferenceService,
          useValue: {
            requireAirports: async (references: Record<string, string>) => {
              const unknown = Object.keys(references).filter((field) => !zones.has(references[field]));
              if (unknown.length > 0) throw new BadRequestException({ message: ['unknown airport'], errors: unknown.map((field) => ({ field, messages: ['unknown'] })) });
              return Object.fromEntries(Object.entries(references).map(([field, code]) => [field, { iata_code: code, time_zone: zones.get(code) }]));
            },
            describeAirports: async (codes: string[]) => {
              const missing = codes.filter((code) => !zones.has(code));
              if (missing.length > 0) throw new ServiceUnavailableException(`Airport reference data has no record for ${missing.join(', ')}`);
              return new Map(codes.map((code) => [code, { iata_code: code, time_zone: zones.get(code) }]));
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
    await Promise.all([flights, airlines, users, bookings].map((model) => (model as Model<unknown>).deleteMany({})));
    ms = (await airlines.create({
      name: 'EgyptAir', code: 'MS', status: ProviderStatus.Active, logo: { assetId: 'a', url: 'http://x/ms.png' },
      baggagePolicy: { extraBagPrice: 25000, currency: 'EGP', maxExtraBagsPerPassenger: 2 },
    }))._id;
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

  let counter = 0;
  /** Economy 10 seats (4 booked, 3 held), Business 4 with a cabin baggage override. Departs 2030-12-05 + `day`. */
  async function flight(overrides: Record<string, unknown> = {}, day = 0): Promise<FlightDocument> {
    counter += 1;
    const departure = new Date(Date.UTC(2030, 11, 5 + day, 10));
    return flights.create({
      flightNumber: `MS${counter}`, airlineId: ms, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: departure, arrivalTime: new Date(departure.getTime() + 5 * 3_600_000),
      departureLocalDate: departure.toISOString().slice(0, 10), status: FlightStatus.Scheduled,
      cabins: [
        { type: CabinType.Business, totalSeats: 4, bookedSeats: 1, heldSeats: 0, price: 90000, currency: 'EGP', freeBaggageAllowance: 2, maxBaggageWeightKg: 32,
          extraBaggage: { extraBagPrice: 10000, currency: 'EGP', maxExtraBagsPerPassenger: 3 } },
        { type: CabinType.Economy, totalSeats: 10, bookedSeats: 4, heldSeats: 3, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
      ],
      ...overrides,
    });
  }

  const mine = (cookie?: string, query = '') => {
    const call = request(app.getHttpServer()).get(`/api/flights/mine${query}`);
    return cookie ? call.set('Cookie', cookie) : call;
  };
  const one = (id: string, cookie?: string) => {
    const call = request(app.getHttpServer()).get(`/api/flights/mine/${id}`);
    return cookie ? call.set('Cookie', cookie) : call;
  };

  describe('authorization', () => {
    it('requires a session (401) on both endpoints', async () => {
      const target = await flight();
      await mine().expect(401);
      await one(target.id).expect(401);
    });

    it.each([UserRole.RegisteredUser, UserRole.HotelModerator, UserRole.Administrator])('rejects %s with 403', async (role) => {
      const cookie = await login(role, role === UserRole.HotelModerator ? new Types.ObjectId() : null);
      const target = await flight();
      await mine(cookie).expect(403);
      await one(target.id, cookie).expect(403);
    });

    it('rejects an unassigned airline moderator and a deactivated airline with 403', async () => {
      const unassigned = await login(UserRole.AirlineModerator, null);
      await mine(unassigned).expect(403);
      await airlines.updateOne({ _id: ms }, { status: ProviderStatus.Deactivated });
      const response = await mine(msModerator).expect(403);
      expect(response.body.message).toContain('deactivated');
    });

    it('never accepts an airline from the request (airlineId is rejected as an unknown query field)', async () => {
      await mine(msModerator, `?airlineId=${ba.toString()}`).expect(400);
    });

    it("returns 404 for another airline's flight, an unknown ID and a malformed ID alike", async () => {
      const foreign = await flight({ airlineId: ba, flightNumber: 'BA1' });
      const responses = await Promise.all([one(foreign.id, msModerator), one(new Types.ObjectId().toString(), msModerator), one('not-an-id', msModerator)]);
      responses.forEach((response) => {
        expect(response.status).toBe(404);
        expect(response.body.message).toBe('Flight not found');
      });
    });
  });

  describe('GET /api/flights/mine', () => {
    it("lists only the moderator's airline, in every effective status, latest departure first", async () => {
      const scheduled = await flight({}, 3);
      const cancelled = await flight({ status: FlightStatus.Cancelled, cancelledAt: new Date('2030-11-30T09:00:00.000Z') }, 2);
      // Stored Scheduled but already past its departure: reported as Departed (FLT-30).
      const overdue = await flight({ departureTime: new Date('2030-12-01T08:00:00.000Z'), arrivalTime: new Date('2030-12-01T12:00:00.000Z'), departureLocalDate: '2030-12-01' });
      await flight({ airlineId: ba, flightNumber: 'BA9' }, 4);

      const response = await mine(msModerator).expect(200);
      expect(response.body).toMatchObject({ total: 3, page: 1, limit: 10, totalPages: 1 });
      expect(response.body.items.map((item: { id: string; status: string }) => [item.id, item.status])).toEqual([
        [scheduled.id, 'Scheduled'],
        [cancelled.id, 'Cancelled'],
        [overdue.id, 'Departed'],
      ]);
      expect(response.body.items[1].cancelledAt).toBe('2030-11-30T09:00:00.000Z');
      expect(response.body.items[0].cancelledAt).toBeNull();
    });

    it('paginates with page size 10 by default (GEN-05) and honours page and limit', async () => {
      for (let day = 0; day < 12; day += 1) await flight({}, day);
      const first = await mine(msModerator).expect(200);
      expect(first.body).toMatchObject({ total: 12, page: 1, limit: 10, totalPages: 2 });
      expect(first.body.items).toHaveLength(10);
      const second = await mine(msModerator, '?page=2').expect(200);
      expect(second.body.items).toHaveLength(2);
      const small = await mine(msModerator, '?limit=5&page=3').expect(200);
      expect(small.body).toMatchObject({ page: 3, limit: 5, totalPages: 3 });
      expect(small.body.items).toHaveLength(2);
    });

    it.each(['?page=0', '?limit=51', '?limit=abc'])('rejects invalid pagination %s with 400', async (query) => {
      await mine(msModerator, query).expect(400);
    });

    it('returns an empty page when the airline has no flights', async () => {
      const response = await mine(msModerator).expect(200);
      expect(response.body).toEqual({ items: [], total: 0, page: 1, limit: 10, totalPages: 0 });
    });

    it('returns cabins in category order with booked, active held and remaining seats and the baggage rules in force', async () => {
      const target = await flight();
      // One expired, unreleased hold of 2 seats: not counted as held (FLT-22).
      await bookings.create({
        bookingReference: 'REFAAAAA', userId: new Types.ObjectId(), flightId: target._id, cabinId: target.cabins[1]._id, seats: 2,
        status: FlightBookingStatus.PendingPayment, holdExpiresAt: new Date(NOW.getTime() - 1),
        passengers: [{ firstName: 'A', lastName: 'B', email: 'a@example.com', extraBags: 0 }, { firstName: 'C', lastName: 'D', email: 'c@example.com', extraBags: 0 }],
        totalAmount: { value: 90100, currency: 'EGP' },
      });

      const [item] = (await mine(msModerator).expect(200)).body.items;
      expect(item.cabins).toEqual([
        {
          id: target.cabins[1]._id.toString(), type: 'Economy', totalSeats: 10, bookedSeats: 4, heldSeats: 1, seatsRemaining: 5,
          price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23,
          extraBaggage: { source: 'airline', extraBagPrice: 25000, currency: 'EGP', maxExtraBagsPerPassenger: 2 },
        },
        {
          id: target.cabins[0]._id.toString(), type: 'Business', totalSeats: 4, bookedSeats: 1, heldSeats: 0, seatsRemaining: 3,
          price: 90000, currency: 'EGP', freeBaggageAllowance: 2, maxBaggageWeightKg: 32,
          extraBaggage: { source: 'cabin', extraBagPrice: 10000, currency: 'EGP', maxExtraBagsPerPassenger: 3 },
        },
      ]);
    });

    it('reports source none when neither the cabin nor the airline has a baggage policy', async () => {
      await airlines.updateOne({ _id: ms }, { baggagePolicy: null });
      await flight({ cabins: [{ type: CabinType.Economy, totalSeats: 5, price: 100, currency: 'EGP', freeBaggageAllowance: 0, maxBaggageWeightKg: 20 }] });
      const [item] = (await mine(msModerator).expect(200)).body.items;
      expect(item.cabins[0].extraBaggage).toEqual({ source: 'none', extraBagPrice: null, currency: null, maxExtraBagsPerPassenger: 0 });
    });

    it('lists a flight without cabins with an empty cabin list', async () => {
      await flight({ cabins: [] });
      const [item] = (await mine(msModerator).expect(200)).body.items;
      expect(item.cabins).toEqual([]);
    });

    it('gives airport-local times with offsets (GEN-06) and null local times when an airport zone is missing', async () => {
      await flight({ departureAirport: 'JFK', arrivalAirport: 'LHR', departureTime: new Date('2030-12-05T23:30:00.000Z'), arrivalTime: new Date('2030-12-06T06:30:00.000Z') });
      const [item] = (await mine(msModerator).expect(200)).body.items;
      expect(item.schedule).toEqual({
        departure: { utc: '2030-12-05T23:30:00Z', local: '2030-12-05T18:30:00-05:00', timeZone: 'America/New_York' },
        arrival: { utc: '2030-12-06T06:30:00Z', local: '2030-12-06T06:30:00+00:00', timeZone: 'Europe/London' },
        durationMinutes: 420,
      });

      zones.delete('JFK');
      const [degraded] = (await mine(msModerator).expect(200)).body.items;
      expect(degraded.schedule.departure).toEqual({ utc: '2030-12-05T23:30:00Z', local: null, timeZone: null });
    });
  });

  describe('GET /api/flights/mine/:id', () => {
    it('returns a Cancelled flight that public details would hide, with its cabins and schedule', async () => {
      const target = await flight({ status: FlightStatus.Cancelled, cancelledAt: NOW });
      const response = await one(target.id, msModerator).expect(200);
      expect(response.body).toMatchObject({
        id: target.id, flightNumber: target.flightNumber, airlineId: ms.toString(), departureAirport: 'CAI', arrivalAirport: 'LHR',
        status: 'Cancelled', cancelledAt: NOW.toISOString(),
        schedule: { departure: { local: '2030-12-05T12:00:00+02:00', timeZone: 'Africa/Cairo' }, durationMinutes: 300 },
      });
      expect(response.body.cabins.map((cabin: { type: string }) => cabin.type)).toEqual(['Economy', 'Business']);
    });

    it("answers 503 instead of guessing local times when an airport's zone is missing (GEN-06)", async () => {
      const target = await flight();
      zones.delete('LHR');
      await one(target.id, msModerator).expect(503);
    });

    it('is not shadowed by the public GET /api/flights/:id route', async () => {
      await mine(msModerator).expect(200);
      // The public route still answers for any other segment.
      await request(app.getHttpServer()).get('/api/flights/6712f8a64ed426807929a789').expect(404);
    });
  });

  it('is registered before the public :id routes in FlightsModule', () => {
    const controllers = FlightsModule.forRoot().controllers ?? [];
    expect(controllers.indexOf(AirlineFlightsController)).toBeGreaterThanOrEqual(0);
    expect(controllers.indexOf(AirlineFlightsController)).toBeLessThan(controllers.indexOf(FlightDetailsController));
  });
});
