import {
  INestApplication,
  Logger,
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
import { Airport, AirportSchema } from '../src/common/reference/airport.schema';
import {
  Airline,
  AirlineSchema,
} from '../src/modules/airlines/schemas/airline.schema';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { AuthorizationModule } from '../src/modules/authorization/authorization.module';
import { FlightBookingReadService } from '../src/modules/flight-bookings/flight-booking-read.service';
import { FlightETicketService } from '../src/modules/flight-bookings/flight-eticket.service';
import { FlightBookingChangeService } from '../src/modules/payments/flight-booking-change.service';
import { FlightBookingChange, FlightBookingChangeSchema } from '../src/modules/payments/schemas/flight-booking-change.schema';
import { FlightBookingSummaryService } from '../src/modules/flight-bookings/flight-booking-summary.service';
import { FlightBookingService } from '../src/modules/flight-bookings/flight-booking.service';
import { FlightBookingsController } from '../src/modules/flight-bookings/flight-bookings.controller';
import {
  FlightBooking,
  FlightBookingSchema,
} from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { FlightInventoryService } from '../src/modules/flights/flight-inventory.service';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { FlightCancellationPolicyService } from '../src/modules/flights/flight-cancellation-policy.service';
import {
  FlightSeatAssignment,
  FlightSeatAssignmentSchema,
} from '../src/modules/flights/schemas/flight-seat-assignment.schema';
import { HotelReservationConfirmationService } from '../src/modules/hotel-bookings/hotel-reservation-confirmation.service';
import { HotelReservationReadService } from '../src/modules/hotel-bookings/hotel-reservation-read.service';
import { HotelReviewService } from '../src/modules/hotel-bookings/hotel-review.service';
import { HotelReservationController } from '../src/modules/hotel-bookings/hotel-reservation.controller';
import { HotelReservationService } from '../src/modules/hotel-bookings/hotel-reservation.service';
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
import { HotelProviderCancellationController, PaidBookingCancellationController } from '../src/modules/payments/paid-booking-cancellation.controller';
import { PaidBookingCancellationService } from '../src/modules/payments/paid-booking-cancellation.service';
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
  const checkoutSessions = new Map<string, Stripe.Checkout.Session>();
  const providerRefunds = new Map<string, Stripe.Refund>();
  const createIntent = jest.fn(
    async (
      params: Stripe.PaymentIntentCreateParams,
      options: Stripe.RequestOptions,
    ) => {
      const id = options.idempotencyKey!.startsWith('payment:')
        ? `pi_${options.idempotencyKey.split(':')[1]}`
        : `pi_${options.idempotencyKey.replaceAll(':', '_')}`;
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
  const createCheckoutSession = jest.fn(
    async (
      params: Stripe.Checkout.SessionCreateParams,
      options: Stripe.RequestOptions,
    ) => {
      const id = `cs_${options.idempotencyKey!.replaceAll(':', '_')}`;
      const existing = checkoutSessions.get(id);
      if (existing) return existing;
      const paymentId = params.metadata!.wayora_payment_id ?? params.metadata!.wayora_change_id!;
      const intent = await createIntent(
        {
          ...params.payment_intent_data!,
          amount: params.line_items![0].price_data!.unit_amount!,
          currency: params.line_items![0].price_data!.currency!,
          metadata: params.payment_intent_data!.metadata,
        } as Stripe.PaymentIntentCreateParams,
        { idempotencyKey: `checkout-session-intent:${paymentId}` },
      );
      const session = {
        id,
        livemode: false,
        mode: 'payment',
        status: 'open',
        payment_status: 'unpaid',
        url: `https://checkout.stripe.com/c/pay/${id}`,
        metadata: params.metadata,
        payment_intent: intent.id,
      } as Stripe.Checkout.Session;
      checkoutSessions.set(id, session);
      return session;
    },
  );
  const expireCheckoutSession = jest.fn(async (id: string) => {
    const session = checkoutSessions.get(id)!;
    session.status = 'expired';
    const intentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent!.id;
    if (intents.get(intentId)?.status !== 'succeeded')
      await cancelIntent(intentId);
    return session;
  });
  const createProviderRefund = async (
    params: Stripe.RefundCreateParams,
    options: Stripe.RequestOptions,
  ) => {
    const id = `re_${options.idempotencyKey!.replaceAll(':', '_')}`;
    const existing = providerRefunds.get(id);
    if (existing) return existing;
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
  let assignedHotelModeratorId = '';

  beforeAll(async () => {
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    database = await mongoose.createConnection(mongo.getUri()).asPromise();
    const models = [
      database.model(FlightBooking.name, FlightBookingSchema),
      database.model(Flight.name, FlightSchema),
      database.model(Airport.name, AirportSchema),
      database.model(FlightSeatAssignment.name, FlightSeatAssignmentSchema),
      database.model(Airline.name, AirlineSchema),
      database.model(Hotel.name, HotelSchema),
      database.model(HotelRoom.name, HotelRoomSchema),
      database.model(HotelReservation.name, HotelReservationSchema),
      database.model(PolicyAcceptance.name, PolicyAcceptanceSchema),
      database.model(Payment.name, PaymentSchema),
      database.model(Refund.name, RefundSchema),
      database.model(Notification.name, NotificationSchema),
      database.model(FlightBookingChange.name, FlightBookingChangeSchema),
    ];
    await Promise.all(models.map((model) => model.init()));
    await database
      .collection('airlines')
      .insertOne({ _id: airlineId, code: 'WA', name: 'WAYORA Air' });
    await database
      .collection('airports')
      .insertOne({ iata_code: 'CAI', time_zone: 'Africa/Cairo' });
    const module = await Test.createTestingModule({
      imports: [AuthorizationModule],
      controllers: [
        BookingPoliciesController,
        PaymentsController,
        RefundsController,
        PaidBookingCancellationController,
        HotelProviderCancellationController,
        FlightBookingsController,
        HotelReservationController,
      ],
      providers: [
        BookingPolicyService,
        PaymentService,
        PaymentBookingService,
        HotelReservationConfirmationService,
        FlightInventoryService,
        FlightCancellationPolicyService,
        AirportReferenceService,
        PaidBookingCancellationService,
        FlightBookingReadService,
        { provide: FlightETicketService, useValue: { createTicket: jest.fn() } },
        {
          provide: FlightBookingChangeService,
          useClass: FlightBookingChangeService,
        },
        HotelReservationReadService,
        { provide: FlightBookingService, useValue: {} },
        { provide: FlightBookingSummaryService, useValue: {} },
        { provide: HotelReservationService, useValue: {} },
        { provide: HotelReviewService, useValue: {} },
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
            get: (key: string) => {
              if (key === 'stripe.secretKey') return 'sk_test_WayoraFixture';
              if (key === 'stripe.webhookSecret') return secret;
              if (key === 'frontendUrl') return 'http://localhost:3000';
              return undefined;
            },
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
              if (token !== 'owner' && token !== 'other' && token !== 'hotel-moderator')
                throw new UnauthorizedException();
              if (token === 'hotel-moderator') {
                return {
                  id: String(otherId),
                  role: UserRole.HotelModerator,
                  assignedProviderId: assignedHotelModeratorId,
                };
              }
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
    Object.assign(gateway.client.checkout.sessions, {
      create: createCheckoutSession,
      retrieve: async (id: string) => checkoutSessions.get(id),
      expire: expireCheckoutSession,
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
  const hotelModerator = 'access_token=hotel-moderator';

  async function heldBooking(
    type: 'hotel' | 'flight',
    hotelRefundPercentage?: number,
  ) {
    const bookingId = new Types.ObjectId();
    const holdExpiresAt = new Date(Date.now() + 600_000);
    const booking = {
      _id: bookingId,
      userId,
      status: 'Pending Payment',
      createdAt: new Date(),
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
        arrivalTime: new Date(Date.now() + 90_000_000),
        departureAirport: 'CAI',
        arrivalAirport: 'LHR',
        status: 'Scheduled',
        cabins: [
          {
            _id: cabinId,
            type: 'Economy',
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
      ...(hotelRefundPercentage === undefined
        ? {}
        : {
            cancellationPolicy: {
              version: 1,
              tiers: [
                {
                  daysBeforeCheckIn: 1,
                  refundPercentage: hotelRefundPercentage,
                },
              ],
            },
          }),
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
      rooms: [{ roomId, name: '101', adults: 1, children: [] }],
    });
    return { bookingId, inventoryId: roomId, collection: 'hotel_reservations' };
  }

  async function heldHotelStay(
    tiers: Array<{ daysBeforeCheckIn: number; refundPercentage: number }>,
  ) {
    const bookingId = new Types.ObjectId();
    const hotelId = new Types.ObjectId();
    const firstRoomId = new Types.ObjectId();
    const secondRoomId = new Types.ObjectId();
    const unrelatedStayId = new Types.ObjectId();
    const holdExpiresAt = new Date(Date.now() + 600_000);
    const checkIn = '2030-12-01';
    const checkOut = '2030-12-03';
    const stay = { startDate: checkIn, endDate: checkOut, holdExpiresAt };
    await database.collection('hotels').insertOne({
      _id: hotelId,
      name: 'WAYORA Hotel',
      checkInTime: '15:00',
      checkOutTime: '11:00',
      cancellationPolicy: { version: 1, tiers },
    });
    await database.collection('hotel_rooms').insertMany([
      {
        _id: firstRoomId,
        hotelId,
        status: 'Active',
        name: '101',
        heldStays: [{ reservationId: bookingId, ...stay }],
      },
      {
        _id: secondRoomId,
        hotelId,
        status: 'Active',
        name: '102',
        heldStays: [
          { reservationId: bookingId, ...stay },
          {
            reservationId: unrelatedStayId,
            startDate: '2031-01-01',
            endDate: '2031-01-03',
            holdExpiresAt,
          },
        ],
      },
    ]);
    await database.collection('hotel_reservations').insertOne({
      _id: bookingId,
      userId,
      status: 'Pending Payment',
      createdAt: new Date(),
      holdExpiresAt,
      totalAmount: { value: amount, currency: 'EGP' },
      bookingReference: `H${String(bookingId).slice(-7)}`,
      hotelId,
      checkIn,
      checkOut,
      rooms: [
        { roomId: firstRoomId, name: '101', adults: 1, children: [] },
        { roomId: secondRoomId, name: '102', adults: 1, children: [] },
      ],
    });
    return { bookingId, hotelId, firstRoomId, secondRoomId, unrelatedStayId };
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

  it('keeps Stripe request diagnostics out of the API response while logging the rejected parameter', async () => {
    const { bookingId } = await heldBooking('flight');
    await accept('flight', bookingId);
    const stripeError = Object.assign(new Error('private Stripe response detail'), {
      type: 'StripeInvalidRequestError',
      code: 'parameter_unknown',
      statusCode: 400,
      requestId: 'req_wayora_fixture',
      param: 'allowed_payment_method_types',
    });
    const warn = jest.spyOn((payments as any).logger, 'warn').mockImplementation();
    createIntent.mockRejectedValueOnce(stripeError);

    const { body } = await start('flight', bookingId).expect(503);

    expect(body.message).toBe('Stripe checkout is temporarily unavailable');
    expect(JSON.stringify(body)).not.toContain('private Stripe response detail');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('param=allowed_payment_method_types'),
    );
    expect(warn.mock.calls[0][0]).not.toContain('private Stripe response detail');
    warn.mockRestore();
  });

  function intentOf(paymentId: string) {
    return intents.get(`pi_${paymentId}`)!;
  }

  async function legacyHostedSessionFor(paymentId: string) {
    const session = await createCheckoutSession({
      mode: 'payment',
      allowed_payment_method_types: ['card'],
      line_items: [{ quantity: 1, price_data: { currency: 'egp', unit_amount: amount, product_data: { name: 'WAYORA booking' } } }],
      metadata: { wayora_payment_id: paymentId },
      payment_intent_data: { metadata: { wayora_payment_id: paymentId } },
      success_url: 'http://localhost:3000/payment?session_id={CHECKOUT_SESSION_ID}',
      cancel_url: 'http://localhost:3000/payment?cancelled=1',
    } as Stripe.Checkout.SessionCreateParams, { idempotencyKey: `checkout:${paymentId}:v0` });
    await database.collection('payments').updateOne(
      { _id: new Types.ObjectId(paymentId) },
      { $set: { stripeCheckoutSessionId: session.id, stripePaymentId: null } },
    );
    return session;
  }

  async function confirmHeldBooking(
    type: 'flight' | 'hotel',
    bookingId: Types.ObjectId,
  ) {
    await accept(type, bookingId);
    const { body } = await start(type, bookingId).expect(200);
    const intent = {
      ...intentOf(body.id),
      status: 'succeeded',
      amount_received: amount,
    };
    await webhook('payment_intent.succeeded', intent).expect(200);
    return intent;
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
    expect(checkout).toMatchObject({
      checkoutUrl: null,
      clientSecret: `pi_${checkout.id}_secret_fixture`,
    });
    expect(createIntent).toHaveBeenCalledWith(
      expect.objectContaining({
        amount,
        currency: 'egp',
        allowed_payment_method_types: ['card'],
        metadata: { wayora_payment_id: checkout.id },
      }),
      { idempotencyKey: `payment:${checkout.id}` },
    );
    expect(createIntent.mock.calls[0][0]).not.toHaveProperty(
      'automatic_payment_methods',
    );
    expect(createCheckoutSession).not.toHaveBeenCalled();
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
      checkoutUrl: null,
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
    const confirmationNotifications = await database
      .collection('notifications')
      .find({ bookingId: String(bookingId), type: 'booking_confirmation' })
      .toArray();
    expect(confirmationNotifications).toHaveLength(1);
    expect(confirmationNotifications[0]).toMatchObject({
      userId: String(userId),
      category: 'booking',
      title: expect.stringMatching(/^Flight booking .+ confirmed$/),
      message: expect.stringContaining('CAI → LHR'),
      eventId: expect.stringMatching(/^flight-payment:.+:confirmed$/),
    });
    expect(confirmationNotifications[0].message).toContain('Total 15000 EGP');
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

    const refundWarning = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    createRefund.mockImplementationOnce(async (params, options) => {
      await createProviderRefund(params, options);
      throw Object.assign(
        new Error('Stripe response failed sk_test_DoNotLog'),
        {
          type: 'StripeConnectionError',
          code: 'api_connection_error',
          statusCode: 503,
          requestId: 'req_fixture',
        },
      );
    });
    await Promise.all([
      refundWorker.processDueRefunds(),
      refundWorker.processDueRefunds(),
    ]);
    expect(
      await database.collection('refunds').findOne({ _id: refund._id }),
    ).toMatchObject({
      status: 'Pending',
      stripeRefundId: null,
      failureReason: expect.stringContaining('retry is scheduled'),
    });
    const warning = refundWarning.mock.calls
      .map(([message]) => String(message))
      .find((message) => message.includes(String(refund._id)));
    expect(warning).toContain('type=StripeConnectionError');
    expect(warning).toContain('code=api_connection_error');
    expect(warning).toContain('status=503');
    expect(warning).toContain('requestId=req_fixture');
    expect(warning).toContain('[redacted]');
    expect(warning).not.toContain('sk_test_DoNotLog');
    refundWarning.mockRestore();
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

  it('reconciles a successful PaymentIntent on the authenticated status-check endpoint for flights and stays', async () => {
    for (const type of ['flight', 'hotel'] as const) {
      const booking = await heldBooking(type);
      await accept(type, booking.bookingId);
      const { body: payment } = await start(type, booking.bookingId).expect(200);
      const captured = { ...intentOf(payment.id), status: 'succeeded', amount_received: amount } as Stripe.PaymentIntent;
      intents.set(captured.id, captured);

      await server().post(`/api/payments/${payment.id}/verify`).set('Cookie', owner).expect(200)
        .expect(({ body }) => expect(body.status).toBe('Succeeded'));
      expect((await database.collection(booking.collection).findOne({ _id: booking.bookingId }))?.status).toBe('Confirmed');
    }
  });

  it('reuses an open legacy session PaymentIntent inside embedded checkout', async () => {
    const booking = await heldBooking('flight');
    await accept('flight', booking.bookingId);
    const { body: payment } = await start('flight', booking.bookingId).expect(200);
    const legacy = await legacyHostedSessionFor(payment.id);
    const legacyIntentId = typeof legacy.payment_intent === 'string' ? legacy.payment_intent : legacy.payment_intent!.id;

    const { body: resumed } = await server().post(`/api/payments/${payment.id}/retry`).set('Cookie', owner).expect(200);
    expect(expireCheckoutSession).not.toHaveBeenCalledWith(legacy.id);
    expect(resumed).toMatchObject({ id: payment.id, checkoutUrl: null, clientSecret: `${legacyIntentId}_secret_fixture` });
    expect((await database.collection('payments').findOne({ _id: new Types.ObjectId(payment.id) }))?.stripePaymentId).toBe(legacyIntentId);

    await database.collection(booking.collection).updateOne({ _id: booking.bookingId }, { $set: { holdExpiresAt: new Date(0) } });
    await database.collection('payments').updateOne({ _id: new Types.ObjectId(payment.id) }, { $set: { holdExpiresAt: new Date(0) } });
    await payments.cancelExpiredIntents();
    expect(cancelIntent).toHaveBeenCalledWith(legacyIntentId);
    expect(intents.get(legacyIntentId)?.status).toBe('canceled');
    expect((await server().get(`/api/payments/${payment.id}`).set('Cookie', owner).expect(200)).body.status).toBe('Cancelled');
  });

  it('confirms both flight and hotel payments from their linked completed Checkout Session', async () => {
    for (const type of ['flight', 'hotel'] as const) {
      const booking = await heldBooking(type);
      await accept(type, booking.bookingId);
      const { body: checkout } = await start(type, booking.bookingId).expect(
        200,
      );
      const session = await legacyHostedSessionFor(checkout.id);
      const sessionIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent!.id;
      const intent = {
        ...intents.get(sessionIntentId)!,
        status: 'succeeded',
        amount_received: amount,
      } as Stripe.PaymentIntent;
      intents.set(intent.id, intent);

      await webhook('checkout.session.completed', {
        ...session,
        id: `cs_unlinked_${checkout.id}`,
        status: 'complete',
        payment_status: 'paid',
      }).expect(200);
      expect(
        (
          await database
            .collection(booking.collection)
            .findOne({ _id: booking.bookingId })
        )?.status,
      ).toBe('Pending Payment');

      session.status = 'complete';
      session.payment_status = 'paid';
      await webhook('checkout.session.completed', session).expect(200);
      expect(
        (
          await database
            .collection(booking.collection)
            .findOne({ _id: booking.bookingId })
        )?.status,
      ).toBe('Confirmed');
      expect(
        await database
          .collection('payments')
          .findOne({ _id: new Types.ObjectId(checkout.id) }),
      ).toMatchObject({ status: 'Succeeded', stripePaymentId: intent.id });
    }
  });

  it('reconciles a completed Checkout Session on the authenticated return without waiting for its webhook', async () => {
    for (const type of ['flight', 'hotel'] as const) {
      const booking = await heldBooking(type);
      await accept(type, booking.bookingId);
      const { body: checkout } = await start(type, booking.bookingId).expect(
        200,
      );
      const session = await legacyHostedSessionFor(checkout.id);
      session.status = 'complete';
      session.payment_status = 'paid';
      const sessionIntentId = typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent!.id;
      const intent = {
        ...intents.get(sessionIntentId)!,
        status: 'succeeded',
        amount_received: amount,
      } as Stripe.PaymentIntent;
      intents.set(intent.id, intent);

      await server()
        .post(`/api/payments/${checkout.id}/verify`)
        .set('Cookie', 'access_token=other')
        .expect(404);
      await server()
        .post(`/api/payments/${checkout.id}/verify`)
        .set('Cookie', owner)
        .expect(200)
        .expect(({ body }) => expect(body.status).toBe('Succeeded'));
      expect(
        (
          await database
            .collection(booking.collection)
            .findOne({ _id: booking.bookingId })
        )?.status,
      ).toBe('Confirmed');
    }
  });

  it('retires legacy demo refunds with synthetic payment IDs without calling Stripe', async () => {
    const booking = await heldBooking('flight');
    await confirmHeldBooking('flight', booking.bookingId);
    const { refund } = await refunds.requestRefund({
      bookingId: booking.bookingId,
      bookingType: RefundBookingType.Flight,
      userId,
      paidAmount: { value: amount, currency: 'EGP' },
      percentage: 100,
      reason: RefundReason.FlightCancelledByAirline,
    });
    await database
      .collection('payments')
      .updateOne(
        { bookingId: booking.bookingId },
        { $set: { stripePaymentId: 'pi_seed_legacy_fixture' } },
      );
    await database
      .collection('refunds')
      .updateOne({ _id: refund._id }, { $unset: { nextAttemptAt: '' } });

    const listRefunds = jest.spyOn(gateway.client.refunds, 'list');
    const createCalls = createRefund.mock.calls.length;
    await refundWorker.processDueRefunds();

    const stored = await database
      .collection('refunds')
      .findOne({ _id: refund._id });
    expect(stored).toMatchObject({ status: 'Pending', nextAttemptAt: null });
    expect(listRefunds).not.toHaveBeenCalled();
    expect(createRefund).toHaveBeenCalledTimes(createCalls);
    listRefunds.mockRestore();
  });

  it('expires an unpaid PaymentIntent and records a full refund for a late captured payment', async () => {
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
    expect(expireCheckoutSession).not.toHaveBeenCalledWith(`cs_checkout_${body.id}_v0`);
    expect(cancelIntent).toHaveBeenCalledWith(intentOf(body.id).id, {}, { idempotencyKey: `expire:${body.id}` });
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

  it('marks an expired payment without a Stripe intent cancelled without creating one', async () => {
    const booking = await heldBooking('hotel');
    await accept('hotel', booking.bookingId);
    const { body } = await start('hotel', booking.bookingId).expect(200);
    await database
      .collection(booking.collection)
      .updateOne(
        { _id: booking.bookingId },
        { $set: { holdExpiresAt: new Date(Date.now() - 60_000) } },
      );
    await database.collection('payments').updateOne(
      { _id: new Types.ObjectId(body.id) },
      {
        $set: {
          holdExpiresAt: new Date(Date.now() - 60_000),
          stripePaymentId: null,
        },
      },
    );
    const createCallsBeforeExpiry = createIntent.mock.calls.length;

    await payments.cancelExpiredIntents();

    expect(createIntent).toHaveBeenCalledTimes(createCallsBeforeExpiry);
    const payment = await database
      .collection('payments')
      .findOne({ _id: new Types.ObjectId(body.id) });
    expect(payment?.status).toBe('Cancelled');
  });

  it('cancels a paid booking after its flight is changed and refunds using the accepted policy', async () => {
    const { bookingId, inventoryId } = await heldBooking('flight');
    await database.collection('airlines').updateOne(
      { _id: airlineId },
      { $set: { cancellationPolicy: { version: 1, tiers: [{ daysBeforeDeparture: 14, refundPercentage: 100 }], updatedAt: new Date() } } },
    );
    await confirmHeldBooking('flight', bookingId);

    const original = await database.collection('flights').findOne({ _id: inventoryId });
    const replacementFlightId = new Types.ObjectId();
    const replacementAirlineId = new Types.ObjectId();
    await database.collection('airlines').insertOne({ _id: replacementAirlineId, code: 'NX', name: 'New Route Air' });
    await database.collection('flights').insertOne({
      ...original!,
      _id: replacementFlightId,
      airlineId: replacementAirlineId,
      flightNumber: String(replacementFlightId),
      departureTime: new Date(Date.now() + 35 * 86_400_000),
      arrivalTime: new Date(Date.now() + 35 * 86_400_000 + 4 * 3_600_000),
      cabins: original!.cabins.map((cabin) => ({ ...cabin, bookedSeats: 1, heldSeats: 0 })),
    });
    await database.collection('flights').updateOne(
      { _id: inventoryId },
      { $set: { 'cabins.0.bookedSeats': 0 } },
    );
    await database.collection('flight_bookings').updateOne(
      { _id: bookingId },
      { $set: { flightId: replacementFlightId } },
    );

    const path = `/api/flight-bookings/${bookingId}`;
    await server().get(`${path}/cancellation-quote`).set('Cookie', owner).expect(200).expect(({ body }) => {
      expect(body).toEqual({ refundPercentage: 100, refundAmount: { value: amount, currency: 'EGP' } });
    });
    await server().post(`${path}/cancel`).set('Cookie', owner).expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ status: 'Cancelled', refund: { amount: { value: amount, currency: 'EGP' }, status: 'Pending' } });
    });
    expect(await database.collection('refunds').countDocuments({ bookingId, reason: 'user_cancellation' })).toBe(1);
  });

  it('refunds a lower flight-change fare and still allows cancellation after a seat assignment', async () => {
    const { bookingId, inventoryId } = await heldBooking('flight');
    const path = `/api/flight-bookings/${bookingId}`;
    const original = await database.collection('flights').findOne({ _id: inventoryId });
    await database.collection('flights').updateOne(
      { _id: inventoryId },
      { $set: { 'cabins.0.price': amount, 'cabins.0.currency': 'EGP' } },
    );
    await database.collection('airlines').updateOne({ _id: airlineId }, {
      $set: { cancellationPolicy: { version: 1, tiers: [{ daysBeforeDeparture: 14, refundPercentage: 100 }], updatedAt: new Date() } },
    });
    const originalIntent = await confirmHeldBooking('flight', bookingId);
    const replacementFlightId = new Types.ObjectId();
    const replacementCabinId = new Types.ObjectId();
    await database.collection('flights').insertOne({
      ...original!,
      _id: replacementFlightId,
      flightNumber: String(replacementFlightId),
      departureTime: new Date(Date.now() + 35 * 86_400_000),
      arrivalTime: new Date(Date.now() + 35 * 86_400_000 + 4 * 3_600_000),
      cabins: [{ ...original!.cabins[0], _id: replacementCabinId, price: amount - 2_000, currency: 'EGP', bookedSeats: 0, heldSeats: 0 }],
    });

    const change = await server().patch(`${path}/change-flight`)
      .set('Cookie', owner)
      .set('Idempotency-Key', 'refund-lower-fare')
      .send({ replacementFlightId: String(replacementFlightId), replacementCabinId: String(replacementCabinId) })
      .expect(200);
    expect(change.body).toMatchObject({ status: 'Applied', amountDifference: -2_000, checkoutUrl: null });
    await refundWorker.processDueRefunds();
    const fareRefund = await database.collection('refunds').findOne({ bookingId, reason: 'fare_adjustment' });
    expect(fareRefund).toMatchObject({ amount: { value: 2_000, currency: 'EGP' }, sourcePaymentIntentId: originalIntent.id, status: 'Refunded' });

    await database.collection('flight_seat_assignments').insertOne({
      bookingId,
      flightId: replacementFlightId,
      cabinId: replacementCabinId,
      seatId: '1A',
      passengerId: new Types.ObjectId(),
      assignedAt: new Date(),
    });
    await server().get(`${path}/cancellation-quote`).set('Cookie', owner).expect(200).expect(({ body }) => {
      expect(body.refundAmount).toEqual({ value: amount - 2_000, currency: 'EGP' });
    });
    const cancelled = await server().post(`${path}/cancel`).set('Cookie', owner).expect(200);
    expect(cancelled.body).toMatchObject({ status: 'Cancelled', refund: { amount: { value: amount - 2_000, currency: 'EGP' }, status: 'Pending' } });
    await refundWorker.processDueRefunds();
    expect(await database.collection('flight_seat_assignments').countDocuments({ bookingId })).toBe(0);
    expect(await database.collection('refunds').aggregate([{ $match: { bookingId } }, { $group: { _id: null, total: { $sum: '$amount.value' } } }]).toArray()).toMatchObject([{ total: amount }]);
  });

  it('uses hosted Checkout for a higher flight-change fare and still allows cancellation after verification', async () => {
    const { bookingId, inventoryId } = await heldBooking('flight');
    const path = `/api/flight-bookings/${bookingId}`;
    const original = await database.collection('flights').findOne({ _id: inventoryId });
    await database.collection('flights').updateOne({ _id: inventoryId }, { $set: { 'cabins.0.price': amount, 'cabins.0.currency': 'EGP' } });
    await database.collection('airlines').updateOne({ _id: airlineId }, {
      $set: { cancellationPolicy: { version: 1, tiers: [{ daysBeforeDeparture: 14, refundPercentage: 100 }], updatedAt: new Date() } },
    });
    await confirmHeldBooking('flight', bookingId);
    const replacementFlightId = new Types.ObjectId();
    const replacementCabinId = new Types.ObjectId();
    await database.collection('flights').insertOne({
      ...original!, _id: replacementFlightId, flightNumber: String(replacementFlightId),
      departureTime: new Date(Date.now() + 35 * 86_400_000),
      arrivalTime: new Date(Date.now() + 35 * 86_400_000 + 4 * 3_600_000),
      cabins: [{ ...original!.cabins[0], _id: replacementCabinId, price: amount + 2_000, currency: 'EGP', bookedSeats: 0, heldSeats: 0 }],
    });
    const pending = await server().patch(`${path}/change-flight`).set('Cookie', owner)
      .set('Idempotency-Key', 'pay-higher-fare')
      .send({ replacementFlightId: String(replacementFlightId), replacementCabinId: String(replacementCabinId) })
      .expect(200);
    expect(pending.body).toMatchObject({ status: 'Pending Payment', amountDifference: 2_000, checkoutUrl: expect.stringMatching(/^https:\/\/checkout\.stripe\.com\//) });
    const changeId = pending.body.id as string;
    const changeRecord = await database.collection('flight_booking_changes').findOne({ _id: new Types.ObjectId(changeId) });
    const checkout = checkoutSessions.get(changeRecord!.stripeCheckoutSessionId)!;
    const paymentIntentId = checkout.payment_intent as string;
    const paidIntent = { ...intents.get(paymentIntentId)!, status: 'succeeded', amount_received: 2_000 } as Stripe.PaymentIntent;
    intents.set(paymentIntentId, paidIntent);
    checkout.status = 'complete';
    checkout.payment_status = 'paid';
    await server().post(`${path}/change-flight/${changeId}/verify`).set('Cookie', owner).expect(200).expect(({ body }) => {
      expect(body).toMatchObject({ status: 'Applied', amountDifference: 2_000 });
    });
    await server().get(`${path}/cancellation-quote`).set('Cookie', owner).expect(200).expect(({ body }) => {
      expect(body.refundAmount).toEqual({ value: amount + 2_000, currency: 'EGP' });
    });
    const cancelled = await server().post(`${path}/cancel`).set('Cookie', owner).expect(200);
    expect(cancelled.body).toMatchObject({ status: 'Cancelled', refund: { amount: { value: amount + 2_000, currency: 'EGP' }, status: 'Pending' } });
    await refundWorker.processDueRefunds();
    const cancellationRefunds = await database.collection('refunds').find({ bookingId, reason: 'user_cancellation' }).toArray();
    expect(cancellationRefunds.reduce((sum, item) => sum + item.amount.value, 0)).toBe(amount + 2_000);
    const originalPayment = await database.collection('payments').findOne({ bookingId });
    expect(cancellationRefunds.map((item) => item.sourcePaymentIntentId).sort()).toEqual([paymentIntentId, originalPayment!.stripePaymentId].sort());
    expect(cancellationRefunds.every((item) => item.status === 'Refunded')).toBe(true);
  });

  it('cancels a paid round trip once, releases both cabins and uses the accepted outbound policy', async () => {
    const { bookingId, inventoryId } = await heldBooking('flight');
    const path = `/api/flight-bookings/${bookingId}`;
    const outboundAirline = new Types.ObjectId();
    const flight = await database
      .collection('flights')
      .findOne({ _id: inventoryId });
    const returnFlightId = new Types.ObjectId();
    const returnCabinId = new Types.ObjectId();
    await database.collection('airlines').insertOne({
      _id: outboundAirline,
      name: 'Outbound Air',
      code: 'OB',
      cancellationPolicy: {
        version: 1,
        tiers: [{ daysBeforeDeparture: 0, refundPercentage: 35.5 }],
        updatedAt: new Date(),
      },
    });
    await database
      .collection('flights')
      .updateOne(
        { _id: inventoryId },
        { $set: { airlineId: outboundAirline } },
      );
    await database.collection('flights').insertOne({
      ...flight!,
      _id: returnFlightId,
      flightNumber: String(returnFlightId),
      departureTime: new Date(Date.now() + 172_800_000),
      arrivalTime: new Date(Date.now() + 176_400_000),
      cabins: [{ ...flight!.cabins[0], _id: returnCabinId }],
    });
    await database
      .collection('flight_bookings')
      .updateOne(
        { _id: bookingId },
        { $set: { tripType: 'round-trip', returnFlightId, returnCabinId } },
      );
    await server().post(`${path}/cancel`).set('Cookie', owner).expect(409);
    const intent = await confirmHeldBooking('flight', bookingId);
    await database
      .collection('airlines')
      .updateOne(
        { _id: outboundAirline },
        { $set: { 'cancellationPolicy.tiers': [] } },
      );
    await database.collection('flight_seat_assignments').insertOne({
      bookingId,
      flightId: inventoryId,
      passengerId: new Types.ObjectId(),
      seatNumber: '1A',
    });

    await server()
      .get(`${path}/cancellation-quote`)
      .set('Cookie', 'access_token=other')
      .expect(404);
    await database
      .collection('flights')
      .updateOne(
        { _id: inventoryId },
        { $set: { departureTime: new Date(0) } },
      );
    await server().post(`${path}/cancel`).set('Cookie', owner).expect(409);
    await database
      .collection('flights')
      .updateOne(
        { _id: inventoryId },
        { $set: { departureTime: flight!.departureTime } },
      );

    const preview = await server()
      .get(`${path}/cancellation-quote`)
      .set('Cookie', owner)
      .expect(200);
    const expected = {
      refundPercentage: 35.5,
      refundAmount: { value: 5325, currency: 'EGP' },
    };
    expect(preview.body).toEqual(expected);
    const cancel = () =>
      server().post(`${path}/cancel`).set('Cookie', owner).expect(200);
    const [first, repeated] = await Promise.all([cancel(), cancel()]);
    expect(first.body).toMatchObject({
      ...expected,
      status: 'Cancelled',
      refund: { status: 'Pending' },
    });
    expect(repeated.body).toEqual(first.body);
    expect(await database.collection('notifications').countDocuments({
      userId: userId.toString(),
      type: 'booking_cancellation',
      bookingId: String(bookingId),
      eventId: `user-cancellation:flight:${bookingId}:${first.body.cancelledAt}`,
    })).toBe(1);
    expect(
      await database.collection('refunds').countDocuments({ bookingId }),
    ).toBe(1);
    expect(
      await database
        .collection('flight_seat_assignments')
        .countDocuments({ bookingId }),
    ).toBe(0);
    for (const id of [inventoryId, returnFlightId]) {
      const segment = await database.collection('flights').findOne({ _id: id });
      expect(segment?.cabins[0].bookedSeats).toBe(0);
    }

    const pending = await server().get(path).set('Cookie', owner).expect(200);
    expect(pending.body.refund).toMatchObject({
      status: 'Pending',
      amount: expected.refundAmount,
    });
    await refundWorker.processDueRefunds();
    const details = await server().get(path).set('Cookie', owner).expect(200);
    expect(details.body.refund.status).toBe('Refunded');
    const persisted = await database
      .collection('refunds')
      .findOne({ bookingId });
    expect(persisted).toMatchObject({
      reason: 'user_cancellation',
      attempts: 1,
      stripeRefundId: expect.stringMatching(/^re_/),
    });
    expect(
      createRefund.mock.calls.filter(
        ([params]) => params.payment_intent === intent.id,
      ),
    ).toHaveLength(1);
  });

  it('cancels every room on an owned confirmed stay and refunds the accepted tier once', async () => {
    const stay = await heldHotelStay([
      { daysBeforeCheckIn: 14, refundPercentage: 80 },
      { daysBeforeCheckIn: 1, refundPercentage: 20 },
    ]);
    const path = `/api/hotel-bookings/${stay.bookingId}`;
    await confirmHeldBooking('hotel', stay.bookingId);
    await database
      .collection('hotels')
      .updateOne(
        { _id: stay.hotelId },
        {
          $set: {
            'cancellationPolicy.tiers': [
              { daysBeforeCheckIn: 0, refundPercentage: 0 },
            ],
          },
        },
      );

    await server()
      .get(`${path}/cancellation-quote`)
      .set('Cookie', 'access_token=other')
      .expect(404);
    await server()
      .post(`${path}/cancel`)
      .set('Cookie', 'access_token=other')
      .expect(404);
    const farQuote = await server()
      .get(`${path}/cancellation-quote`)
      .set('Cookie', owner)
      .expect(200);
    expect(farQuote.body).toEqual({
      refundPercentage: 80,
      refundAmount: { value: 12_000, currency: 'EGP' },
    });

    const today = new Date().toISOString().slice(0, 10);
    await database
      .collection('hotel_reservations')
      .updateOne({ _id: stay.bookingId }, { $set: { checkIn: today } });
    await server()
      .get(`${path}/cancellation-quote`)
      .set('Cookie', owner)
      .expect(409);
    await server().post(`${path}/cancel`).set('Cookie', owner).expect(409);

    const soon = new Date(Date.now() + 2 * 86_400_000)
      .toISOString()
      .slice(0, 10);
    await database
      .collection('hotel_reservations')
      .updateOne({ _id: stay.bookingId }, { $set: { checkIn: soon } });
    const quote = await server()
      .get(`${path}/cancellation-quote`)
      .set('Cookie', owner)
      .expect(200);
    expect(quote.body).toEqual({
      refundPercentage: 20,
      refundAmount: { value: 3_000, currency: 'EGP' },
    });

    await server()
      .post(`${path}/cancel`)
      .set('Cookie', owner)
      .send({ roomIds: [String(stay.firstRoomId)] })
      .expect(400);
    await database
      .collection('hotel_reservations')
      .updateOne({ _id: stay.bookingId }, { $set: { status: 'Completed' } });
    await server().post(`${path}/cancel`).set('Cookie', owner).expect(409);
    await database
      .collection('hotel_reservations')
      .updateOne({ _id: stay.bookingId }, { $set: { status: 'Confirmed' } });

    const pendingId = new Types.ObjectId();
    await database.collection('hotel_reservations').insertOne({
      _id: pendingId,
      userId,
      hotelId: stay.hotelId,
      status: 'Pending Payment',
      bookingReference: `P${String(pendingId).slice(-7)}`,
      checkIn: '2030-12-01',
      checkOut: '2030-12-03',
      totalAmount: { value: amount, currency: 'EGP' },
      holdExpiresAt: new Date(Date.now() + 600_000),
      rooms: [],
    });
    await server()
      .post(`/api/hotel-bookings/${pendingId}/cancel`)
      .set('Cookie', owner)
      .expect(409);

    const cancel = () =>
      server().post(`${path}/cancel`).set('Cookie', owner).expect(200);
    const [first, repeated] = await Promise.all([cancel(), cancel()]);
    expect(first.body).toMatchObject({
      ...quote.body,
      bookingId: String(stay.bookingId),
      status: 'Cancelled',
      refund: { amount: quote.body.refundAmount, status: 'Pending' },
    });
    expect(repeated.body).toEqual(first.body);
    expect(await database.collection('notifications').countDocuments({
      userId: userId.toString(),
      type: 'booking_cancellation',
      bookingId: String(stay.bookingId),
      eventId: `user-cancellation:hotel:${stay.bookingId}:${first.body.cancelledAt}`,
    })).toBe(1);
    expect(
      await database
        .collection('refunds')
        .countDocuments({ bookingId: stay.bookingId }),
    ).toBe(1);
    expect(
      await database
        .collection('refunds')
        .findOne({ bookingId: stay.bookingId }),
    ).toMatchObject({
      reason: 'user_cancellation',
      percentage: 20,
      amount: { value: 3_000, currency: 'EGP' },
    });

    const firstRoom = await database
      .collection('hotel_rooms')
      .findOne({ _id: stay.firstRoomId });
    const secondRoom = await database
      .collection('hotel_rooms')
      .findOne({ _id: stay.secondRoomId });
    expect(firstRoom?.heldStays).toEqual([]);
    expect(secondRoom?.heldStays).toEqual([
      expect.objectContaining({ reservationId: stay.unrelatedStayId }),
    ]);
    expect(
      (
        await database
          .collection('hotel_reservations')
          .findOne({ _id: stay.bookingId })
      )?.status,
    ).toBe('Cancelled');
    const replay = await server()
      .post(`${path}/cancel`)
      .set('Cookie', owner)
      .expect(200);
    expect(replay.body).toEqual(first.body);
    expect(
      await database
        .collection('refunds')
        .countDocuments({ bookingId: stay.bookingId }),
    ).toBe(1);
  });

  it('allows only the assigned hotel moderator to cancel a confirmed stay with one full refund and notification', async () => {
    const pending = await heldHotelStay([]);
    assignedHotelModeratorId = String(pending.hotelId);
    await server()
      .post(`/api/hotel-bookings/${pending.bookingId}/provider-cancel`)
      .expect(401);
    await server()
      .post(`/api/hotel-bookings/${pending.bookingId}/provider-cancel`)
      .set('Cookie', owner)
      .expect(403);
    assignedHotelModeratorId = new Types.ObjectId().toString();
    await server()
      .post(`/api/hotel-bookings/${pending.bookingId}/provider-cancel`)
      .set('Cookie', hotelModerator)
      .expect(404);
    assignedHotelModeratorId = String(pending.hotelId);
    await server()
      .post(`/api/hotel-bookings/${pending.bookingId}/provider-cancel`)
      .set('Cookie', hotelModerator)
      .expect(409);

    const stay = await heldHotelStay([
      { daysBeforeCheckIn: 30, refundPercentage: 10 },
    ]);
    assignedHotelModeratorId = String(stay.hotelId);
    await confirmHeldBooking('hotel', stay.bookingId);
    const path = `/api/hotel-bookings/${stay.bookingId}/provider-cancel`;
    const cancel = () => server().post(path).set('Cookie', hotelModerator).expect(200);
    const [first, concurrent] = await Promise.all([cancel(), cancel()]);
    expect(first.body).toMatchObject({
      refundPercentage: 100,
      refundAmount: { value: amount, currency: 'EGP' },
      bookingId: String(stay.bookingId),
      status: 'Cancelled',
      refund: {
        amount: { value: amount, currency: 'EGP' },
        status: 'Pending',
      },
    });
    expect(concurrent.body).toEqual(first.body);
    await server()
      .post(`/api/hotel-bookings/${stay.bookingId}/cancel`)
      .set('Cookie', owner)
      .expect(200);
    expect(
      await database.collection('refunds').findOne({ bookingId: stay.bookingId }),
    ).toMatchObject({
      reason: RefundReason.HotelCancelledByProvider,
      percentage: 100,
      amount: { value: amount, currency: 'EGP' },
    });
    expect(
      await database.collection('refunds').countDocuments({ bookingId: stay.bookingId }),
    ).toBe(1);
    expect(
      await database.collection('notifications').countDocuments({
        userId: userId.toString(),
        type: 'booking_cancellation',
        bookingId: String(stay.bookingId),
        eventId: `provider-cancellation:hotel:${stay.bookingId}`,
      }),
    ).toBe(1);
    const firstRoom = await database.collection('hotel_rooms').findOne({ _id: stay.firstRoomId });
    const secondRoom = await database.collection('hotel_rooms').findOne({ _id: stay.secondRoomId });
    expect(firstRoom?.heldStays).toEqual([]);
    expect(secondRoom?.heldStays).toEqual([
      expect.objectContaining({ reservationId: stay.unrelatedStayId }),
    ]);
    expect(
      await database.collection('hotel_reservations').findOne({ _id: stay.bookingId }),
    ).toMatchObject({
      status: 'Cancelled',
      cancellationInitiator: 'provider',
      cancellationRefundPercentage: 100,
    });
  });

  it.each([0, 0.001])(
    'releases a hotel reservation whose refund rounds to zero (%s%%)',
    async (percentage) => {
      const { bookingId, inventoryId } = await heldBooking('hotel', percentage);
      const path = `/api/hotel-bookings/${bookingId}`;
      const intent = await confirmHeldBooking('hotel', bookingId);
      const confirmed = await database
        .collection('hotel_reservations')
        .findOne({ _id: bookingId });
      await database
        .collection('hotel_reservations')
        .updateOne(
          { _id: bookingId },
          { $set: { checkIn: new Date().toISOString().slice(0, 10) } },
        );
      await server().post(`${path}/cancel`).set('Cookie', owner).expect(409);
      await database
        .collection('hotel_reservations')
        .updateOne(
          { _id: bookingId },
          { $set: { checkIn: confirmed!.checkIn } },
        );

      const cancellation = await server()
        .post(`${path}/cancel`)
        .set('Cookie', owner)
        .expect(200);
      expect(cancellation.body).toMatchObject({
        status: 'Cancelled',
        refundPercentage: percentage,
        refundAmount: { value: 0, currency: 'EGP' },
        refund: null,
      });
      const replay = await server()
        .post(`${path}/cancel`)
        .set('Cookie', owner)
        .expect(200);
      expect(replay.body).toEqual(cancellation.body);
      expect(
        await database.collection('refunds').countDocuments({ bookingId }),
      ).toBe(0);
      expect(
        (await database.collection('hotel_rooms').findOne({ _id: inventoryId }))
          ?.heldStays,
      ).toEqual([]);
      await refundWorker.processDueRefunds();
      expect(
        createRefund.mock.calls.filter(
          ([params]) => params.payment_intent === intent.id,
        ),
      ).toHaveLength(0);
      const details = await server().get(path).set('Cookie', owner).expect(200);
      expect(details.body).toMatchObject({ status: 'Cancelled' });
      expect(details.body.refund).toBeUndefined();
    },
  );

  it('records a terminal Stripe failure and delivers the requested and failed notifications once', async () => {
    const { bookingId } = await heldBooking('hotel', 50);
    const path = `/api/hotel-bookings/${bookingId}`;
    const intent = await confirmHeldBooking('hotel', bookingId);
    const { body: cancellation } = await server()
      .post(`${path}/cancel`)
      .set('Cookie', owner)
      .expect(200);
    const id = cancellation.refund.id;
    const providerRefund = await createProviderRefund(
      {
        payment_intent: intent.id,
        amount: amount / 2,
        metadata: { wayora_refund_id: id },
      },
      { idempotencyKey: `refund:hotel:${bookingId}` },
    );
    providerRefund.status = 'failed';
    providerRefund.failure_reason = 'expired_or_canceled_card';

    await webhook('refund.failed', providerRefund).expect(200);
    await webhook('refund.failed', providerRefund).expect(200);
    await refundWorker.processDueRefunds();
    await refundWorker.processDueRefunds();
    const details = await server().get(path).set('Cookie', owner).expect(200);
    expect(details.body.refund).toMatchObject({ id, status: 'Failed' });
    expect(
      await database.collection('refunds').findOne({ bookingId }),
    ).toMatchObject({
      status: 'Failed',
      stripeRefundId: providerRefund.id,
      failureReason: 'expired_or_canceled_card',
      nextAttemptAt: null,
    });
    expect(
      createRefund.mock.calls.filter(
        ([params]) => params.payment_intent === intent.id,
      ),
    ).toHaveLength(0);
    for (const status of ['Pending', 'Failed']) {
      expect(
        await database
          .collection('notifications')
          .countDocuments({ eventId: `refund:${id}:${status}` }),
      ).toBe(1);
    }
    expect(
      await database
        .collection('notifications')
        .findOne({ eventId: `refund:${id}:Pending` }),
    ).toMatchObject({
      message:
        'Your refund is being processed. We will update this booking when it has been sent.',
    });
    expect(
      await database
        .collection('notifications')
        .findOne({ eventId: `refund:${id}:Failed` }),
    ).toMatchObject({
      message:
        'We could not complete your refund. Please contact support and include your booking reference.',
    });
  });
});
