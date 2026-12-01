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
import type { App } from 'supertest/types';
import { PlatformCurrencyService } from '../src/common/currency/platform-currency.service';
import { AdminBookingAnalyticsController } from '../src/modules/admin/admin-booking-analytics.controller';
import { AdminBookingAnalyticsService } from '../src/modules/admin/admin-booking-analytics.service';
import { AirlineSchema } from '../src/modules/airlines/schemas/airline.schema';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { AuthorizationModule } from '../src/modules/authorization/authorization.module';
import {
  FlightBooking,
  FlightBookingSchema,
} from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { FlightSchema } from '../src/modules/flights/schemas/flight.schema';
import { HotelReservationSchema } from '../src/modules/hotel-bookings/schemas/hotel-reservation.schema';
import { HotelSchema } from '../src/modules/hotels/schemas/hotel.schema';
import { PolicyBookingType } from '../src/modules/payments/dto/booking-policies.dto';
import { RefundStatus } from '../src/modules/payments/refund-status';
import {
  PaymentSchema,
  PaymentStatus,
} from '../src/modules/payments/schemas/payment.schema';
import { RefundSchema } from '../src/modules/payments/schemas/refund.schema';

jest.setTimeout(120_000);

describe('Admin booking analytics (BON-01)', () => {
  const path = '/api/admin/bookings/analytics';
  const period = { dateFrom: '2026-11-01', dateTo: '2026-11-30' };
  const adminCookie = 'access_token=admin';
  let mongo: MongoMemoryServer;
  let db: Connection;
  let app: INestApplication<App>;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    db = await mongoose.createConnection(mongo.getUri()).asPromise();
    const fixture = await Test.createTestingModule({
      imports: [AuthorizationModule],
      controllers: [AdminBookingAnalyticsController],
      providers: [
        AdminBookingAnalyticsService,
        {
          provide: getModelToken(FlightBooking.name),
          useValue: db.model(FlightBooking.name, FlightBookingSchema),
        },
        {
          provide: PlatformCurrencyService,
          useValue: { getCurrency: jest.fn().mockResolvedValue('EGP') },
        },
        {
          provide: AuthSessionService,
          useValue: {
            authenticateAccessToken(token: string) {
              switch (token) {
                case 'admin':
                  return { id: 'admin', role: UserRole.Administrator };
                case 'traveler':
                  return { id: 'traveler', role: UserRole.RegisteredUser };
                case 'airline':
                  return { id: 'airline', role: UserRole.AirlineModerator };
                case 'hotel':
                  return { id: 'hotel', role: UserRole.HotelModerator };
                default:
                  throw new UnauthorizedException();
              }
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
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await db?.close();
    await mongo?.stop();
  });

  it('rejects missing and invalid sessions and all other authenticated roles', async () => {
    await request(app.getHttpServer()).get(path).query(period).expect(401);
    await request(app.getHttpServer())
      .get(path)
      .query(period)
      .set('Cookie', 'access_token=invalid')
      .expect(401);
    for (const token of ['traveler', 'airline', 'hotel']) {
      await request(app.getHttpServer())
        .get(path)
        .query(period)
        .set('Cookie', `access_token=${token}`)
        .expect(403);
    }
  });

  it.each([
    {},
    { dateFrom: '2026-11-30' },
    { dateFrom: '2026-11-31', dateTo: '2026-12-01' },
    { dateFrom: '2026-11-01T00:00:00Z', dateTo: '2026-12-01' },
    { dateFrom: ['2026-11-01', '2026-11-02'], dateTo: '2026-12-01' },
    { dateFrom: '2026-12-01', dateTo: '2026-11-30' },
  ])('rejects invalid periods %j', async (query) => {
    await request(app.getHttpServer())
      .get(path)
      .query(query)
      .set('Cookie', adminCookie)
      .expect(400);
  });

  it('returns a valid empty result for a single day without bookings', async () => {
    const day = { dateFrom: '2026-10-11', dateTo: '2026-10-11' };
    await request(app.getHttpServer())
      .get(path)
      .query(day)
      .set('Cookie', adminCookie)
      .expect(200, { period: day, providers: [] });
  });

  it('groups both booking types and calculates net revenue with inclusive UTC dates', async () => {
    const airlineId = new Types.ObjectId();
    const otherAirlineId = new Types.ObjectId();
    const flightId = new Types.ObjectId();
    const returnFlightId = new Types.ObjectId();
    const otherFlightId = new Types.ObjectId();
    const hotelId = new Types.ObjectId();
    const cancelledFlight = new Types.ObjectId();
    const unpaidFlight = new Types.ObjectId();
    const failedPaymentFlight = new Types.ObjectId();
    const expiredFlight = new Types.ObjectId();
    const earlierFlight = new Types.ObjectId();
    const paidHotel = new Types.ObjectId();
    const unpaidHotel = new Types.ObjectId();
    const refundedHotel = new Types.ObjectId();
    const laterHotel = new Types.ObjectId();
    const firstInstant = new Date('2026-11-01T00:00:00.000Z');
    const lastInstant = new Date('2026-11-30T23:59:59.999Z');

    await Promise.all([
      db.collection(AirlineSchema.get('collection')!).insertMany([
        { _id: airlineId, name: 'Airline A' },
        { _id: otherAirlineId, name: 'Airline B' },
      ]),
      db.collection(FlightSchema.get('collection')!).insertMany([
        { _id: flightId, airlineId },
        { _id: returnFlightId, airlineId },
        { _id: otherFlightId, airlineId: otherAirlineId },
      ]),
      db
        .collection(HotelSchema.get('collection')!)
        .insertOne({ _id: hotelId, name: 'Hotel A' }),
      db.collection(FlightBookingSchema.get('collection')!).insertMany([
        {
          _id: cancelledFlight,
          flightId,
          returnFlightId,
          status: 'Cancelled',
          createdAt: firstInstant,
        },
        {
          _id: unpaidFlight,
          flightId,
          status: 'Pending Payment',
          createdAt: lastInstant,
        },
        {
          _id: failedPaymentFlight,
          flightId,
          status: 'Pending Payment',
          createdAt: lastInstant,
        },
        {
          _id: expiredFlight,
          flightId: otherFlightId,
          status: 'Expired',
          createdAt: firstInstant,
        },
        {
          _id: earlierFlight,
          flightId,
          status: 'Confirmed',
          createdAt: new Date(firstInstant.getTime() - 1),
        },
      ]),
      db.collection(HotelReservationSchema.get('collection')!).insertMany([
        {
          _id: paidHotel,
          hotelId,
          status: 'Completed',
          createdAt: lastInstant,
        },
        {
          _id: unpaidHotel,
          hotelId,
          status: 'Cancelled',
          createdAt: firstInstant,
        },
        {
          _id: refundedHotel,
          hotelId,
          status: 'Cancelled',
          createdAt: lastInstant,
        },
        {
          _id: laterHotel,
          hotelId,
          status: 'Confirmed',
          createdAt: new Date(lastInstant.getTime() + 1),
        },
      ]),
      db
        .collection(PaymentSchema.get('collection')!)
        .insertMany([
          payment(
            cancelledFlight,
            PolicyBookingType.Flight,
            PaymentStatus.Succeeded,
            12001,
          ),
          payment(
            failedPaymentFlight,
            PolicyBookingType.Flight,
            PaymentStatus.Failed,
            8888,
          ),
          payment(
            expiredFlight,
            PolicyBookingType.Flight,
            PaymentStatus.RefundRequired,
            9999,
          ),
          payment(
            earlierFlight,
            PolicyBookingType.Flight,
            PaymentStatus.Succeeded,
            9999,
          ),
          payment(
            paidHotel,
            PolicyBookingType.Hotel,
            PaymentStatus.Succeeded,
            5900,
          ),
          payment(
            refundedHotel,
            PolicyBookingType.Hotel,
            PaymentStatus.Succeeded,
            4000,
          ),
          payment(
            laterHotel,
            PolicyBookingType.Hotel,
            PaymentStatus.Succeeded,
            9999,
          ),
        ]),
      db
        .collection(RefundSchema.get('collection')!)
        .insertMany([
          refund(
            cancelledFlight,
            PolicyBookingType.Flight,
            RefundStatus.Refunded,
            3000,
          ),
          refund(
            paidHotel,
            PolicyBookingType.Hotel,
            RefundStatus.Pending,
            1000,
          ),
          refund(
            refundedHotel,
            PolicyBookingType.Hotel,
            RefundStatus.Refunded,
            4000,
          ),
          refund(
            expiredFlight,
            PolicyBookingType.Flight,
            RefundStatus.Refunded,
            9999,
          ),
        ]),
    ]);

    await request(app.getHttpServer())
      .get(path)
      .query(period)
      .set('Cookie', adminCookie)
      .expect(200, {
        period,
        providers: [
          {
            bookingType: 'flight',
            providerId: String(airlineId),
            providerName: 'Airline A',
            bookingCount: 3,
            revenue: { value: 9001, currency: 'EGP' },
          },
          {
            bookingType: 'flight',
            providerId: String(otherAirlineId),
            providerName: 'Airline B',
            bookingCount: 1,
            revenue: { value: 0, currency: 'EGP' },
          },
          {
            bookingType: 'hotel',
            providerId: String(hotelId),
            providerName: 'Hotel A',
            bookingCount: 3,
            revenue: { value: 5900, currency: 'EGP' },
          },
        ],
      });
  });

  it('rejects a report with recorded money in another currency', async () => {
    const hotelId = new Types.ObjectId();
    const bookingId = new Types.ObjectId();
    await db.collection(HotelReservationSchema.get('collection')!).insertOne({
      _id: bookingId,
      hotelId,
      createdAt: new Date('2026-12-05T12:00:00.000Z'),
    });
    await db.collection(PaymentSchema.get('collection')!).insertOne({
      ...payment(
        bookingId,
        PolicyBookingType.Hotel,
        PaymentStatus.Succeeded,
        1000,
      ),
      currency: 'USD',
    });

    await request(app.getHttpServer())
      .get(path)
      .query({ dateFrom: '2026-12-05', dateTo: '2026-12-05' })
      .set('Cookie', adminCookie)
      .expect(503);
  });
});

function payment(
  bookingId: Types.ObjectId,
  bookingType: PolicyBookingType,
  status: PaymentStatus,
  amount: number,
) {
  return { bookingId, bookingType, status, amount, currency: 'EGP' };
}

function refund(
  bookingId: Types.ObjectId,
  bookingType: PolicyBookingType,
  status: RefundStatus,
  value: number,
) {
  return { bookingId, bookingType, status, amount: { value, currency: 'EGP' } };
}
