import {
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Connection, Types } from 'mongoose';
import type Stripe from 'stripe';
import request from 'supertest';
import type { App } from 'supertest/types';
import { PlatformCurrencyService } from '../src/common/currency/platform-currency.service';
import {
  Airline,
  AirlineSchema,
} from '../src/modules/airlines/schemas/airline.schema';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { AuthorizationModule } from '../src/modules/authorization/authorization.module';
import {
  FlightBooking,
  FlightBookingSchema,
} from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { FlightInventoryService } from '../src/modules/flights/flight-inventory.service';
import { HotelReservationConfirmationService } from '../src/modules/hotel-bookings/hotel-reservation-confirmation.service';
import {
  Flight,
  FlightSchema,
} from '../src/modules/flights/schemas/flight.schema';
import {
  HotelReservation,
  HotelReservationSchema,
} from '../src/modules/hotel-bookings/schemas/hotel-reservation.schema';
import {
  HotelRoom,
  HotelRoomSchema,
} from '../src/modules/hotels/schemas/hotel-room.schema';
import { Hotel, HotelSchema } from '../src/modules/hotels/schemas/hotel.schema';
import { NotificationService } from '../src/modules/notifications/notification.service';
import {
  Notification,
  NotificationSchema,
} from '../src/modules/notifications/schemas/notification.schema';
import { BookingPoliciesController } from '../src/modules/payments/booking-policies.controller';
import { BookingPolicyService } from '../src/modules/payments/booking-policy.service';
import { PaymentBookingService } from '../src/modules/payments/payment-booking.service';
import { PaymentService } from '../src/modules/payments/payment.service';
import {
  PaymentsController,
  RefundsController,
} from '../src/modules/payments/payments.controller';
import { RefundExecutionService } from '../src/modules/payments/refund-execution.service';
import {
  RefundBookingType,
  RefundReason,
} from '../src/modules/payments/refund-status';
import { RefundService } from '../src/modules/payments/refund.service';
import {
  Payment,
  PaymentSchema,
} from '../src/modules/payments/schemas/payment.schema';
import {
  PolicyAcceptance,
  PolicyAcceptanceSchema,
} from '../src/modules/payments/schemas/policy-acceptance.schema';
import {
  Refund,
  RefundSchema,
} from '../src/modules/payments/schemas/refund.schema';
import { StripeTestGateway } from '../src/modules/payments/stripe-test-gateway';

jest.setTimeout(120_000);

describe('Stripe test-mode payments (PAY-01)', () => {
  const userId = new Types.ObjectId();
  const otherId = new Types.ObjectId();
  const airlineId = new Types.ObjectId();
  const amount = 15_000;
  const secret = 'whsec_wayorafixture';
  const intents = new Map<string, Stripe.PaymentIntent>();
  const providerRefunds = new Map<string, Stripe.Refund>();
  const createIntent = jest.fn(
    async (
      params: Stripe.PaymentIntentCreateParams,
      options: Stripe.RequestOptions,
    ) => {
      const id = `pi_${options.idempotencyKey!.split(':')[1]}`;
      const intent =
        intents.get(id) ??
        ({
          id,
          livemode: false,
          amount: params.amount,
          amount_received: 0,
          currency: params.currency,
          metadata: params.metadata,
          status: 'requires_payment_method',
          client_secret: `${id}_secret_fixture`,
        } as Stripe.PaymentIntent);
      intents.set(id, intent);
      return intent;
    },
  );
  const cancelIntent = jest.fn(async (id: string) => {
    const intent = {
      ...intents.get(id)!,
      status: 'canceled',
    } as Stripe.PaymentIntent;
    intents.set(id, intent);
    return intent;
  });
  const createProviderRefund = async (
    params: Stripe.RefundCreateParams,
    options: Stripe.RequestOptions,
  ) => {
    const id = `re_${options.idempotencyKey!.split(':').at(-1)}`;
    const refund = {
      id,
      payment_intent: params.payment_intent,
      metadata: params.metadata,
      amount: params.amount,
      currency: 'egp',
      status: 'succeeded',
    } as Stripe.Refund;
    providerRefunds.set(id, refund);
    return refund;
  };
  const createRefund = jest.fn(createProviderRefund);
  let mongo: MongoMemoryReplSet;
  let database: Connection;
  let app: INestApplication<App>;
  let gateway: StripeTestGateway;
  let payments: PaymentService;
  let refunds: RefundService;
  let refundWorker: RefundExecutionService;

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    database = await mongoose.createConnection(mongo.getUri()).asPromise();
    const models = [
      database.model(FlightBooking.name, FlightBookingSchema),
      database.model(Flight.name, FlightSchema),
      database.model(Airline.name, AirlineSchema),
      database.model(Hotel.name, HotelSchema),
      database.model(HotelRoom.name, HotelRoomSchema),
      database.model(HotelReservation.name, HotelReservationSchema),
      database.model(PolicyAcceptance.name, PolicyAcceptanceSchema),
      database.model(Payment.name, PaymentSchema),
      database.model(Refund.name, RefundSchema),
      database.model(Notification.name, NotificationSchema),
    ];
    await Promise.all(models.map((model) => model.init()));
    await database
      .collection('airlines')
      .insertOne({ _id: airlineId, code: 'WA', name: 'WAYORA Air' });
    const module = await Test.createTestingModule({
      imports: [AuthorizationModule],
      controllers: [
        BookingPoliciesController,
        PaymentsController,
        RefundsController,
      ],
      providers: [
        BookingPolicyService,
        PaymentService,
        PaymentBookingService,
        HotelReservationConfirmationService,
        FlightInventoryService,
        RefundService,
        RefundExecutionService,
        NotificationService,
        StripeTestGateway,
        ...models.map((model) => ({
          provide: getModelToken(model.modelName),
          useValue: model,
        })),
        {
          provide: ConfigService,
          useValue: {
            get: (key: string) =>
              key === 'stripe.secretKey' ? 'sk_test_WayoraFixture' : secret,
          },
        },
        {
          provide: PlatformCurrencyService,
          useValue: {
            assertConfigured: async (currency: string) => {
              if (currency !== 'EGP') throw new Error('Unexpected currency');
            },
          },
        },
        {
          provide: AuthSessionService,
          useValue: {
            authenticateAccessToken(token: string) {
              if (token !== 'owner' && token !== 'other')
                throw new UnauthorizedException();
              return {
                id: String(token === 'owner' ? userId : otherId),
                role: UserRole.RegisteredUser,
              };
            },
          },
        },
      ],
    }).compile();
    gateway = module.get(StripeTestGateway);
    payments = module.get(PaymentService);
    refunds = module.get(RefundService);
    refundWorker = module.get(RefundExecutionService);
    Object.assign(gateway.client.paymentIntents, {
      create: createIntent,
      retrieve: async (id: string) => intents.get(id),
      cancel: cancelIntent,
    });
    Object.assign(gateway.client.refunds, {
      create: createRefund,
      retrieve: async (id: string) => providerRefunds.get(id),
      list: (input: Stripe.RefundListParams) => ({
        async *[Symbol.asyncIterator]() {
          for (const refund of providerRefunds.values())
            if (refund.payment_intent === input.payment_intent) yield refund;
        },
      }),
    });
    app = module.createNestApplication({ rawBody: true });
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
    await database?.close();
    await mongo?.stop();
  });

  const server = () => request(app.getHttpServer());
  const owner = 'access_token=owner';

  async function heldBooking(type: 'hotel' | 'flight') {
    const bookingId = new Types.ObjectId();
    const holdExpiresAt = new Date(Date.now() + 600_000);
    const booking = {
      _id: bookingId,
      userId,
      status: 'Pending Payment',
      holdExpiresAt,
      totalAmount: { value: amount, currency: 'EGP' },
      bookingReference: String(bookingId).slice(-8).toUpperCase(),
    };
    if (type === 'flight') {
      const flightId = new Types.ObjectId();
      const cabinId = new Types.ObjectId();
      await database.collection('flights').insertOne({
        _id: flightId,
        airlineId,
        flightNumber: String(flightId),
        departureTime: new Date(Date.now() + 86_400_000),
        status: 'Scheduled',
        cabins: [
          {
            _id: cabinId,
            heldSeats: 1,
            bookedSeats: 0,
            totalSeats: 10,
            freeBaggageAllowance: 1,
            maxBaggageWeightKg: 23,
          },
        ],
      });
      await database
        .collection('flight_bookings')
        .insertOne({ ...booking, flightId, cabinId, seats: 1 });
      return {
        bookingId,
        inventoryId: flightId,
        collection: 'flight_bookings',
      };
    }
    const hotelId = new Types.ObjectId();
    const roomId = new Types.ObjectId();
    await database.collection('hotels').insertOne({
      _id: hotelId,
      name: 'WAYORA Hotel',
      checkInTime: '15:00',
      checkOutTime: '11:00',
    });
    const checkIn = '2030-12-01';
    const checkOut = '2030-12-02';
    await database.collection('hotel_rooms').insertOne({
      _id: roomId,
      hotelId,
      status: 'Active',
      name: '101',
      heldStays: [
        {
          reservationId: bookingId,
          startDate: checkIn,
          endDate: checkOut,
          holdExpiresAt,
        },
      ],
    });
    await database.collection('hotel_reservations').insertOne({
      ...booking,
      hotelId,
      checkIn,
      checkOut,
      rooms: [{ roomId }],
    });
    return { bookingId, inventoryId: roomId, collection: 'hotel_reservations' };
  }

  async function accept(type: string, bookingId: Types.ObjectId) {
    const path = `/api/bookings/${type}/${bookingId}`;
    const review = await server()
      .get(`${path}/policies`)
      .set('Cookie', owner)
      .expect(200);
    await server()
      .post(`${path}/accept-policies`)
      .set('Cookie', owner)
      .send({ accepted: true, revision: review.body.revision })
      .expect(200);
  }

  function start(type: string, id: Types.ObjectId) {
    return server()
      .post('/api/payments')
      .set('Cookie', owner)
      .send({ bookingType: type, bookingId: String(id) });
  }

  function webhook(
    type: string,
    object: unknown,
    valid = true,
    livemode = false,
  ) {
    const payload = JSON.stringify({
      id: 'evt_test_wayora',
      type,
      livemode,
      data: { object },
    });
    const signature = gateway.client.webhooks.generateTestHeaderString({
      payload,
      secret: valid ? secret : 'other_signing_secret',
    });
    return server()
      .post('/api/payments/webhook')
      .set('Stripe-Signature', signature)
      .set('Content-Type', 'application/json')
      .send(payload);
  }

  function intentOf(paymentId: string) {
    return intents.get(`pi_${paymentId}`)!;
  }

  it('requires ownership, explicit consent and a server amount; verifies signed success once after failure and retry', async () => {
    const { bookingId, inventoryId, collection } = await heldBooking('flight');
    await start('flight', bookingId).expect(409);
    await accept('flight', bookingId);
    await server()
      .post('/api/payments')
      .set('Cookie', 'access_token=other')
      .send({ bookingType: 'flight', bookingId: String(bookingId) })
      .expect(404);
    await server()
      .post('/api/payments')
      .set('Cookie', owner)
      .send({
        bookingType: 'flight',
        bookingId: String(bookingId),
        cardNumber: 'test-field',
      })
      .expect(400);

    const { body: checkout } = await start('flight', bookingId).expect(200);
    const { body: repeated } = await start('flight', bookingId).expect(200);
    expect(repeated).toEqual(checkout);
    expect(checkout).toMatchObject({
      amount,
      currency: 'EGP',
      status: 'Pending',
    });
    expect(createIntent).toHaveBeenCalledWith(
      expect.objectContaining({ amount, currency: 'egp' }),
      { idempotencyKey: `payment:${checkout.id}` },
    );
    const intent = intentOf(checkout.id);
    const captured = {
      ...intent,
      status: 'succeeded',
      amount_received: amount,
    };
    await webhook('payment_intent.succeeded', captured, false).expect(400);
    await webhook('payment_intent.succeeded', captured, true, true).expect(400);
    await webhook('payment_intent.succeeded', {
      ...captured,
      amount_received: amount - 1,
    }).expect(400);
    await webhook('payment_intent.payment_failed', intent).expect(200);
    expect(
      (await database.collection(collection).findOne({ _id: bookingId }))
        ?.status,
    ).toBe('Pending Payment');
    const failed = await server()
      .get(`/api/payments/${checkout.id}`)
      .set('Cookie', owner)
      .expect(200);
    expect(failed.body.status).toBe('Failed');
    expect(failed.body.clientSecret).toBeUndefined();
    const retry = await server()
      .post(`/api/payments/${checkout.id}/retry`)
      .set('Cookie', owner)
      .expect(200);
    expect(retry.body).toMatchObject({
      id: checkout.id,
      clientSecret: checkout.clientSecret,
    });

    await Promise.all([
      webhook('payment_intent.succeeded', captured).expect(200),
      webhook('payment_intent.succeeded', captured).expect(200),
    ]);
    await webhook('payment_intent.payment_failed', intent).expect(200);
    expect(
      (await database.collection(collection).findOne({ _id: bookingId }))
        ?.status,
    ).toBe('Confirmed');
    const flight = await database
      .collection('flights')
      .findOne({ _id: inventoryId });
    expect(flight?.cabins[0]).toMatchObject({ heldSeats: 0, bookedSeats: 1 });
    expect(
      await database.collection('payments').countDocuments({ bookingId }),
    ).toBe(1);
    expect(
      await database.collection('payments').findOne({ bookingId }),
    ).toMatchObject({ status: 'Succeeded', stripePaymentId: intent.id });
  });

  it('confirms held hotel rooms and executes the shared provider-cancellation refund exactly once', async () => {
    const hotel = await heldBooking('hotel');
    await accept('hotel', hotel.bookingId);
    const { body } = await start('hotel', hotel.bookingId).expect(200);
    await webhook('payment_intent.succeeded', {
      ...intentOf(body.id),
      status: 'succeeded',
      amount_received: amount,
    }).expect(200);
    expect(
      (
        await database
          .collection(hotel.collection)
          .findOne({ _id: hotel.bookingId })
      )?.status,
    ).toBe('Confirmed');
    const room = await database
      .collection('hotel_rooms')
      .findOne({ _id: hotel.inventoryId });
    expect(room?.heldStays[0].holdExpiresAt).toBeNull();

    const flight = await heldBooking('flight');
    await accept('flight', flight.bookingId);
    const { body: flightPayment } = await start(
      'flight',
      flight.bookingId,
    ).expect(200);
    await webhook('payment_intent.succeeded', {
      ...intentOf(flightPayment.id),
      status: 'succeeded',
      amount_received: amount,
    }).expect(200);
    const { refund } = await refunds.requestRefund({
      bookingId: flight.bookingId,
      bookingType: RefundBookingType.Flight,
      userId,
      paidAmount: { value: amount, currency: 'EGP' },
      percentage: 100,
      reason: RefundReason.FlightCancelledByAirline,
    });

    createRefund.mockImplementationOnce(async (params, options) => {
      await createProviderRefund(params, options);
      throw new Error('Response lost after Stripe accepted the refund');
    });
    await Promise.all([
      refundWorker.processDueRefunds(),
      refundWorker.processDueRefunds(),
    ]);
    expect(
      await database.collection('refunds').findOne({ _id: refund._id }),
    ).toMatchObject({ status: 'Failed', stripeRefundId: null });
    await database
      .collection('refunds')
      .updateOne({ _id: refund._id }, { $set: { nextAttemptAt: new Date(0) } });
    await refundWorker.processDueRefunds();
    expect(createRefund).toHaveBeenCalledWith(
      expect.objectContaining({
        amount,
        payment_intent: intentOf(flightPayment.id).id,
      }),
      { idempotencyKey: `refund:flight:${flight.bookingId}` },
    );
    const stripeRefund = [...providerRefunds.values()].find(
      (item) => item.metadata?.wayora_refund_id === String(refund._id),
    )!;
    await webhook('refund.updated', stripeRefund).expect(200);
    await refundWorker.processDueRefunds();
    const record = await server()
      .get(`/api/refunds/${refund._id}`)
      .set('Cookie', owner)
      .expect(200);
    expect(record.body.status).toBe('Refunded');
    expect(
      createRefund.mock.calls.filter(
        ([params]) => params.payment_intent === intentOf(flightPayment.id).id,
      ),
    ).toHaveLength(1);
    expect(
      await database
        .collection('notifications')
        .countDocuments({ eventId: `refund:${refund._id}:Refunded` }),
    ).toBe(1);

    await refunds.requestRefund({
      bookingId: hotel.bookingId,
      bookingType: RefundBookingType.Hotel,
      userId,
      paidAmount: { value: amount, currency: 'EGP' },
      percentage: 50,
      reason: RefundReason.UserCancellation,
    });
    await refundWorker.processDueRefunds();
    expect(createRefund).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: amount / 2,
        payment_intent: intentOf(body.id).id,
      }),
      { idempotencyKey: `refund:hotel:${hotel.bookingId}` },
    );
  });

  it('cancels an unpaid expired intent and records a full refund for a late captured payment', async () => {
    const open = await heldBooking('hotel');
    await accept('hotel', open.bookingId);
    const { body } = await start('hotel', open.bookingId).expect(200);
    await database
      .collection(open.collection)
      .updateOne(
        { _id: open.bookingId },
        { $set: { holdExpiresAt: new Date(0) } },
      );
    await database
      .collection('payments')
      .updateOne(
        { _id: new Types.ObjectId(body.id) },
        { $set: { holdExpiresAt: new Date(0) } },
      );
    await server()
      .post(`/api/payments/${body.id}/retry`)
      .set('Cookie', owner)
      .expect(409);
    await payments.cancelExpiredIntents();
    expect(cancelIntent).toHaveBeenCalledWith(
      intentOf(body.id).id,
      {},
      { idempotencyKey: `expire:${body.id}` },
    );
    const status = await server()
      .get(`/api/payments/${body.id}`)
      .set('Cookie', owner)
      .expect(200);
    expect(status.body.status).toBe('Cancelled');

    const late = await heldBooking('hotel');
    await accept('hotel', late.bookingId);
    const { body: checkout } = await start('hotel', late.bookingId).expect(200);
    await database
      .collection(late.collection)
      .updateOne({ _id: late.bookingId }, { $set: { status: 'Expired' } });
    await webhook('payment_intent.succeeded', {
      ...intentOf(checkout.id),
      status: 'succeeded',
      amount_received: amount,
    }).expect(200);
    expect(
      (
        await database
          .collection(late.collection)
          .findOne({ _id: late.bookingId })
      )?.status,
    ).toBe('Expired');
    expect(
      await database
        .collection('refunds')
        .findOne({ bookingId: late.bookingId }),
    ).toMatchObject({
      amount: { value: amount, currency: 'EGP' },
      reason: 'paid_after_hold',
      status: 'Pending',
    });
  });
});
