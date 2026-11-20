import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';
import {
  Airline,
  AirlineSchema,
} from '../src/modules/airlines/schemas/airline.schema';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { AuthorizationModule } from '../src/modules/authorization/authorization.module';
import { FlightBookingStatus } from '../src/modules/flight-bookings/flight-booking-status';
import {
  FlightBooking,
  FlightBookingSchema,
} from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { TripType } from '../src/modules/flights/round-trip';
import {
  Flight,
  FlightSchema,
} from '../src/modules/flights/schemas/flight.schema';
import { Hotel, HotelSchema } from '../src/modules/hotels/schemas/hotel.schema';
import { BookingPoliciesController } from '../src/modules/payments/booking-policies.controller';
import { BookingPolicyService } from '../src/modules/payments/booking-policy.service';
import { PolicyBookingType } from '../src/modules/payments/dto/booking-policies.dto';
import {
  HotelReservationPolicySource,
  HotelReservationPolicySourceSchema,
} from '../src/modules/payments/schemas/hotel-reservation-policy-source.schema';
import {
  PolicyAcceptance,
  PolicyAcceptanceSchema,
} from '../src/modules/payments/schemas/policy-acceptance.schema';

jest.setTimeout(120_000);

describe('Booking policy acceptance (PAY-02)', () => {
  const ownerId = new Types.ObjectId();
  const actor = { id: ownerId.toString(), role: UserRole.RegisteredUser };
  const sessions = {
    owner: actor,
    other: {
      id: new Types.ObjectId().toString(),
      role: UserRole.RegisteredUser,
    },
    admin: {
      id: new Types.ObjectId().toString(),
      role: UserRole.Administrator,
    },
  };
  const flightBookingId = new Types.ObjectId();
  const hotelBookingId = new Types.ObjectId();
  const hotelId = new Types.ObjectId();
  const flightPath = `/api/bookings/flight/${flightBookingId}`;
  const hotelPath = `/api/bookings/hotel/${hotelBookingId}`;
  const cookie = 'access_token=owner';
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let app: INestApplication<App>;
  let gate: BookingPolicyService;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri()).asPromise();
    const models = [
      connection.model(FlightBooking.name, FlightBookingSchema),
      connection.model(Flight.name, FlightSchema),
      connection.model(Airline.name, AirlineSchema),
      connection.model(Hotel.name, HotelSchema),
      connection.model(
        HotelReservationPolicySource.name,
        HotelReservationPolicySourceSchema,
      ),
      connection.model(PolicyAcceptance.name, PolicyAcceptanceSchema),
    ];
    const module = await Test.createTestingModule({
      imports: [AuthorizationModule],
      controllers: [BookingPoliciesController],
      providers: [
        BookingPolicyService,
        ...models.map((model) => ({
          provide: getModelToken(model.modelName),
          useValue: model,
        })),
        {
          provide: AuthSessionService,
          useValue: {
            authenticateAccessToken(token: keyof typeof sessions) {
              const session = sessions[token];
              if (!session) throw new UnauthorizedException();
              return session;
            },
          },
        },
      ],
    }).compile();
    gate = module.get(BookingPolicyService);
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: validationExceptionFactory,
      }),
    );
    await app.init();

    const airlineId = new Types.ObjectId();
    const returnAirlineId = new Types.ObjectId();
    const flightId = new Types.ObjectId();
    const returnFlightId = new Types.ObjectId();
    const cabinId = new Types.ObjectId();
    const returnCabinId = new Types.ObjectId();
    const hold = {
      userId: ownerId,
      status: FlightBookingStatus.PendingPayment,
      holdExpiresAt: new Date(Date.now() + 600_000),
    };
    const tiers = [{ daysBeforeDeparture: 7, refundPercentage: 50 }];
    const baggagePolicy = {
      extraBagPrice: 15_000,
      currency: 'EGP',
      maxExtraBagsPerPassenger: 2,
    };
    await Promise.all([
      connection.collection('airlines').insertMany([
        {
          _id: airlineId,
          name: 'Outbound Air',
          code: 'MS',
          baggagePolicy,
          cancellationPolicy: { version: 1, tiers, updatedAt: new Date() },
        },
        { _id: returnAirlineId, name: 'Return Air', code: 'RX', baggagePolicy },
      ]),
      connection.collection('flights').insertMany([
        {
          _id: flightId,
          airlineId,
          flightNumber: 'MS985',
          cabins: [
            { _id: cabinId, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
          ],
        },
        {
          _id: returnFlightId,
          airlineId: returnAirlineId,
          flightNumber: 'RX100',
          cabins: [
            {
              _id: returnCabinId,
              freeBaggageAllowance: 0,
              maxBaggageWeightKg: 20,
              extraBaggage: { ...baggagePolicy, extraBagPrice: 25_000 },
            },
          ],
        },
      ]),
      connection.collection('flight_bookings').insertOne({
        _id: flightBookingId,
        ...hold,
        flightId,
        cabinId,
        returnFlightId,
        returnCabinId,
        tripType: TripType.RoundTrip,
      }),
      connection
        .collection('hotel_reservations')
        .insertOne({ _id: hotelBookingId, ...hold, hotelId }),
      connection.collection('hotels').insertOne({
        _id: hotelId,
        name: 'Cairo Hotel',
        checkInTime: '15:00',
        checkOutTime: '11:00',
        cancellationPolicy: {
          version: 1,
          tiers: [{ daysBeforeCheckIn: 3, refundPercentage: 70 }],
        },
      }),
    ]);
  });

  afterAll(async () => {
    await app?.close();
    await connection?.close();
    await mongo?.stop();
  });

  it('requires explicit acceptance for both booked flight segments and preserves one timestamp on retries', async () => {
    const server = request(app.getHttpServer());
    const get = await server
      .get(`${flightPath}/policies`)
      .set('Cookie', cookie)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    const { revision } = get.body;
    expect(get.body.segments).toMatchObject([
      {
        direction: 'outbound',
        airlineName: 'Outbound Air',
        cancellationPolicy: {
          version: 1,
          tiers: [{ daysBeforeDeparture: 7, refundPercentage: 50 }],
        },
        baggagePolicy: {
          source: 'airline',
          extraBagPrice: 15_000,
          freeBaggageAllowance: 1,
          maxWeightPerBagKg: 23,
        },
      },
      {
        direction: 'return',
        airlineName: 'Return Air',
        cancellationPolicy: { configured: false, tiers: [] },
        baggagePolicy: {
          source: 'cabin',
          extraBagPrice: 25_000,
          freeBaggageAllowance: 0,
          maxWeightPerBagKg: 20,
        },
      },
    ]);

    const submit = (body: object) =>
      server
        .post(`${flightPath}/accept-policies`)
        .set('Cookie', cookie)
        .send(body);
    await Promise.all(
      [undefined, false, 'false', 'true', 1].map((accepted) =>
        submit({ accepted, revision }).expect(400),
      ),
    );
    await submit({ accepted: true }).expect(400);
    await expect(
      gate.assertAcceptedForPayment(
        actor,
        PolicyBookingType.Flight,
        flightBookingId.toString(),
      ),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      await connection
        .collection('booking_policy_acceptances')
        .countDocuments({ bookingId: flightBookingId }),
    ).toBe(0);

    const results = await Promise.all([
      submit({ accepted: true, revision }).expect(200),
      submit({ accepted: true, revision }).expect(200),
    ]);
    expect(results[0].body).toEqual(results[1].body);
    await expect(
      gate.assertAcceptedForPayment(
        actor,
        PolicyBookingType.Flight,
        flightBookingId.toString(),
      ),
    ).resolves.toMatchObject(results[0].body);
    const saved = await connection
      .collection('booking_policy_acceptances')
      .find({ bookingId: flightBookingId })
      .toArray();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      userId: ownerId,
      acceptedAt: new Date(results[0].body.acceptedAt),
      snapshot: { bookingType: 'flight', segments: get.body.segments },
    });
  });

  it('rejects a missing or stale hotel acceptance and retains the reviewed terms for audit', async () => {
    const server = request(app.getHttpServer());
    await server.get(`${hotelPath}/policies`).expect(401);
    await server
      .get(`${hotelPath}/policies`)
      .set('Cookie', 'access_token=other')
      .expect(404);
    await server
      .get(`${hotelPath}/policies`)
      .set('Cookie', 'access_token=admin')
      .expect(403);
    await server
      .get(`/api/bookings/train/${hotelBookingId}/policies`)
      .set('Cookie', cookie)
      .expect(400);

    const get = await server
      .get(`${hotelPath}/policies`)
      .set('Cookie', cookie)
      .expect(200);
    expect(get.body.policies).toEqual({
      checkInTime: '15:00',
      checkOutTime: '11:00',
      cancellationPolicy: {
        version: 1,
        configured: true,
        tiers: [{ daysBeforeCheckIn: 3, refundPercentage: 70 }],
      },
    });
    const { revision } = get.body;
    const check = () =>
      gate.assertAcceptedForPayment(
        actor,
        PolicyBookingType.Hotel,
        hotelBookingId.toString(),
      );
    await expect(check()).rejects.toMatchObject({ status: 409 });
    const submit = (value: string, session = cookie) =>
      server
        .post(`${hotelPath}/accept-policies`)
        .set('Cookie', session)
        .send({ accepted: true, revision: value });
    await submit(revision, 'access_token=other').expect(404);
    const flight = await server
      .get(`${flightPath}/policies`)
      .set('Cookie', cookie)
      .expect(200);
    await submit(flight.body.revision).expect(409);
    const { body: original } = await submit(revision).expect(200);
    await expect(check()).resolves.toMatchObject(original);

    await connection
      .collection('hotels')
      .updateOne({ _id: hotelId }, { $set: { checkInTime: '16:00' } });
    await submit(revision).expect(409);
    await expect(check()).rejects.toMatchObject({ status: 409 });
    const { body: current } = await server
      .get(`${hotelPath}/policies`)
      .set('Cookie', cookie)
      .expect(200);
    expect(current.policies.checkInTime).toBe('16:00');
    const { body: refreshed } = await submit(current.revision).expect(200);
    await expect(check()).resolves.toMatchObject(refreshed);
    const receipts = connection.collection('booking_policy_acceptances');
    expect(await receipts.countDocuments({ bookingId: hotelBookingId })).toBe(
      2,
    );
    expect(
      await receipts.findOne({ bookingId: hotelBookingId, revision }),
    ).toMatchObject({
      snapshot: { policies: { checkInTime: '15:00', checkOutTime: '11:00' } },
    });

    await connection
      .collection('hotel_reservations')
      .updateOne(
        { _id: hotelBookingId },
        { $set: { holdExpiresAt: new Date(0) } },
      );
    await submit(current.revision).expect(409);
    await expect(check()).rejects.toMatchObject({ status: 409 });
  });
});
