import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { Cabin } from './schemas/cabin.schema';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { loadReferenceDatasets, seedReferenceData } from '../../database/seeds/reference-data.seeder';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { FlightBookingCancellationService } from '../flight-bookings/flight-booking-cancellation.service';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { NotificationService } from '../notifications/notification.service';
import { Notification, NotificationSchema } from '../notifications/schemas/notification.schema';
import { RefundStatus } from '../payments/refund-status';
import { RefundService } from '../payments/refund.service';
import { Payment, PaymentSchema, PaymentStatus } from '../payments/schemas/payment.schema';
import { Refund, RefundSchema } from '../payments/schemas/refund.schema';
import { AirportReferenceService } from './airport-reference.service';
import { CabinType } from './cabin-type';
import { CancelFlightDto } from './dto/cancel-flight.dto';
import { FlightCancellationHandler } from './flight-booking-integration';
import { FlightCancellationService } from './flight-cancellation.service';
import { FlightInventoryService } from './flight-inventory.service';
import { TripType } from './round-trip';
import { FlightStatus, bookableFlightFilter } from './flight-status';
import { FlightsService } from './flights.service';
import { FlightSeatsService } from './flight-seats.service';
import { Flight, FlightSchema } from './schemas/flight.schema';
import { FlightSeatAssignment, FlightSeatAssignmentSchema } from './schemas/flight-seat-assignment.schema';

jest.setTimeout(180_000);

describe('Flight cancellation (FLT-06)', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  let flights: Model<Flight>;
  let users: Model<User>;
  let airlines: Model<Airline>;
  let bookings: Model<FlightBooking>;
  let seatAssignments: Model<FlightSeatAssignment>;
  let refunds: Model<Refund>;
  let payments: Model<Payment>;
  let notificationModel: Model<Notification>;
  let flightsService: FlightsService;
  let airportService: AirportReferenceService;
  let notifications: NotificationService;
  let refundService: RefundService;
  let bookingHandler: FlightBookingCancellationService;
  let inventory: FlightInventoryService;
  let egyptAir: Types.ObjectId;
  let moderator: AuthenticatedUser;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    connection = await mongoose.createConnection(replSet.getUri(), { dbName: 'wayora-cancellation-test' }).asPromise();
    const model = <T>(name: string, schema: mongoose.Schema) => connection.model(name, schema) as unknown as Model<T>;
    flights = model<Flight>(Flight.name, FlightSchema);
    users = model<User>(User.name, UserSchema);
    airlines = model<Airline>(Airline.name, AirlineSchema);
    bookings = model<FlightBooking>(FlightBooking.name, FlightBookingSchema);
    refunds = model<Refund>(Refund.name, RefundSchema);
    payments = model<Payment>(Payment.name, PaymentSchema);
    notificationModel = model<Notification>(Notification.name, NotificationSchema);
    seatAssignments = model<FlightSeatAssignment>(FlightSeatAssignment.name, FlightSeatAssignmentSchema);
    const airports = model<Airport>(Airport.name, AirportSchema);
    const cities = model<City>(City.name, CitySchema);
    const countries = model<Country>(Country.name, CountrySchema);
    const attractions = model<Attraction>(Attraction.name, AttractionSchema);
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());
    // Collections must exist before they are written inside a transaction.
    await Promise.all([flights, users, airlines, bookings, refunds, payments, notificationModel, seatAssignments].map((entry) => entry.createCollection()));
    await Promise.all([flights.createIndexes(), refunds.createIndexes()]);

    airportService = new AirportReferenceService(airports, cities, countries);
    flightsService = new FlightsService(airportService, flights, users, airlines);
    notifications = new NotificationService(notificationModel);
    const currency = new PlatformCurrencyService({ get: () => 'EGP' } as unknown as ConfigService, countries);
    refundService = new RefundService(currency, refunds, payments);
    inventory = new FlightInventoryService(flights);
    bookingHandler = new FlightBookingCancellationService(refundService, inventory, bookings);
  });

  beforeEach(async () => {
    await Promise.all(([flights, users, airlines, bookings, refunds, payments, notificationModel, seatAssignments] as Model<any>[]).map((entry) => entry.deleteMany({})));
    egyptAir = await airline('MS');
    moderator = await account(UserRole.AirlineModerator, egyptAir);
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  const service = (handler: FlightCancellationHandler | null = bookingHandler) =>
    new FlightCancellationService(
      flightsService, airportService, notifications, handler ?? undefined, flights, connection, undefined,
      new FlightSeatsService(flights, seatAssignments),
    );

  async function airline(code: string, status = ProviderStatus.Active) {
    return (await airlines.create({ name: `${code} Air`, code, status, logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
  }

  async function account(role: UserRole, assignedProviderId: Types.ObjectId | null = null): Promise<AuthenticatedUser> {
    const user = await users.create({
      name: role, email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash', role,
      termsAndPrivacyConsent: true, assignedProviderId,
    });
    return { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false };
  }

  async function flight(overrides: Partial<Flight> = {}) {
    return flights.create({
      flightNumber: 'MS985', airlineId: egyptAir, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-01T12:30:00Z'), arrivalTime: new Date('2030-12-01T18:45:00Z'),
      departureLocalDate: '2030-12-01', status: FlightStatus.Scheduled,
      cabins: [{
        type: CabinType.Economy, totalSeats: 100, price: 45050, currency: 'EGP', freeBaggageAllowance: 1,
        maxBaggageWeightKg: 23, bookedSeats: 5, heldSeats: 2,
      }],
      ...overrides,
    });
  }

  async function booking(flightId: Types.ObjectId, status: FlightBookingStatus, overrides: Partial<FlightBooking> = {}) {
    const flightRecord = await flights.findById(flightId);
    const created = await bookings.create({
      userId: new Types.ObjectId(), flightId, cabinId: flightRecord!.cabins[0]._id, seats: 1, status,
      passengers: Array.from({ length: overrides.seats ?? 1 }, (_, index) => ({
        firstName: `Test${index + 1}`, lastName: 'Passenger', email: `passenger${index + 1}@example.com`, extraBags: 0,
      })),
      totalAmount: { value: 45050, currency: 'EGP' },
      holdExpiresAt: status === FlightBookingStatus.PendingPayment ? new Date(Date.now() + 10 * 60_000) : null,
      ...overrides,
    });
    if (status === FlightBookingStatus.Confirmed) {
      await payments.create({
        bookingType: 'flight', bookingId: created._id, userId: created.userId,
        acceptanceId: new Types.ObjectId(), holdExpiresAt: new Date(Date.now() - 60_000),
        stripePaymentId: `pi_test_${created.id}`, amount: created.totalAmount.value,
        currency: created.totalAmount.currency, status: PaymentStatus.Succeeded,
      });
    }
    return created;
  }

  /** A flight with Confirmed x2, Pending Payment x1, and one booking in each other state. */
  async function populatedFlight() {
    const target = await flight();
    const confirmed = [
      await booking(target._id, FlightBookingStatus.Confirmed, { seats: 2, totalAmount: { value: 90100, currency: 'EGP' } }),
      await booking(target._id, FlightBookingStatus.Confirmed),
    ];
    const pending = [await booking(target._id, FlightBookingStatus.PendingPayment, { seats: 2 })];
    const others = [
      await booking(target._id, FlightBookingStatus.Expired),
      await booking(target._id, FlightBookingStatus.Cancelled),
      await booking(target._id, FlightBookingStatus.Completed),
    ];
    return { target, confirmed, pending, others };
  }

  it('cancels the flight, its Confirmed bookings with 100% refunds, and releases pending holds', async () => {
    const { target, confirmed, pending, others } = await populatedFlight();

    const result = await service().cancel(moderator, target.id);

    expect(result).toMatchObject({
      flight: { id: target.id, status: FlightStatus.Cancelled },
      cancelledBookings: 2,
      refundsRequested: 2,
      releasedHolds: 1,
      notifications: { sent: 3, failed: 0 },
    });
    const stored = (await flights.findById(target.id).lean())!;
    expect(stored).toMatchObject({ status: FlightStatus.Cancelled, cancelledBy: new Types.ObjectId(moderator.id) });
    expect(stored.cancelledAt).toBeInstanceOf(Date);
    expect(stored.cabins[0]).toMatchObject({ bookedSeats: 0, heldSeats: 0 });

    for (const entry of confirmed) {
      expect(await bookings.findById(entry._id).lean()).toMatchObject({ status: FlightBookingStatus.Cancelled, closeReason: 'flight_cancelled' });
    }
    expect(await bookings.findById(pending[0]._id).lean()).toMatchObject({ status: FlightBookingStatus.Expired, closeReason: 'flight_cancelled' });
    expect((await bookings.find({ _id: { $in: others.map((entry) => entry._id) } }).lean()).map((entry) => entry.status).sort())
      .toEqual([FlightBookingStatus.Cancelled, FlightBookingStatus.Completed, FlightBookingStatus.Expired].sort());

    const storedRefunds = await refunds.find().sort({ 'amount.value': -1 }).lean();
    expect(storedRefunds).toEqual([
      expect.objectContaining({
        bookingId: confirmed[0]._id, bookingType: 'flight', amount: { value: 90100, currency: 'EGP' }, percentage: 100,
        reason: 'flight_cancelled_by_airline', status: RefundStatus.Pending, idempotencyKey: expect.stringContaining(`refund:flight:${confirmed[0]._id}:flight-cancelled-by-airline`),
        stripeRefundId: null,
      }),
      expect.objectContaining({ bookingId: confirmed[1]._id, amount: { value: 45050, currency: 'EGP' }, percentage: 100 }),
    ]);
  });

  it('releases the surviving segment inventory when an airline cancels a round trip', async () => {
    const outbound = await flight({ flightNumber: 'MS986' });
    const inbound = await flight({
      flightNumber: 'MS987',
      departureAirport: 'LHR',
      arrivalAirport: 'CAI',
      departureTime: new Date('2030-12-02T12:30:00Z'),
      arrivalTime: new Date('2030-12-02T18:45:00Z'),
      departureLocalDate: '2030-12-02',
      cabins: [{ ...(outbound.cabins[0] as unknown as { toObject(): Cabin & { _id: Types.ObjectId } }).toObject(), bookedSeats: 1, heldSeats: 1 }],
    });
    const confirmed = await booking(outbound._id, FlightBookingStatus.Confirmed, {
      tripType: TripType.RoundTrip, returnFlightId: inbound._id, returnCabinId: inbound.cabins[0]._id,
    });
    const pending = await booking(outbound._id, FlightBookingStatus.PendingPayment, {
      tripType: TripType.RoundTrip, returnFlightId: inbound._id, returnCabinId: inbound.cabins[0]._id,
    });

    await service().cancel(moderator, outbound.id);

    expect(await bookings.findById(confirmed._id).lean()).toMatchObject({ status: FlightBookingStatus.Cancelled, closeReason: 'flight_cancelled' });
    expect(await bookings.findById(pending._id).lean()).toMatchObject({ status: FlightBookingStatus.Expired, closeReason: 'flight_cancelled' });
    expect((await flights.findById(inbound._id).lean())!.cabins[0]).toMatchObject({ bookedSeats: 0, heldSeats: 0 });
  });

  it("releases the flight's seat selections in the same transaction (FLT-28), and keeps them on rollback", async () => {
    const { target, confirmed } = await populatedFlight();
    const other = await flight({ flightNumber: 'MS986', departureLocalDate: '2030-12-02', departureTime: new Date('2030-12-02T12:30:00Z'), arrivalTime: new Date('2030-12-02T18:45:00Z') });
    const seat = (flightDoc: typeof target, seatId: string) => ({
      flightId: flightDoc._id, cabinId: flightDoc.cabins[0]._id, seatId, bookingId: confirmed[0]._id, passengerId: new Types.ObjectId(), assignedAt: new Date(),
    });
    await seatAssignments.insertMany([seat(target, '1A'), seat(target, '1B'), seat(other, '1A')]);

    const failing: FlightCancellationHandler = { handleFlightCancelled: () => Promise.reject(new Error('booking step failed')) };
    await expect(service(failing).cancel(moderator, target.id)).rejects.toThrow('booking step failed');
    expect(await seatAssignments.countDocuments({ flightId: target._id })).toBe(2);

    await service().cancel(moderator, target.id);
    expect(await seatAssignments.countDocuments({ flightId: target._id })).toBe(0);
    expect(await seatAssignments.countDocuments({ flightId: other._id })).toBe(1);
  });

  it('keeps every booking and refund record (nothing is deleted)', async () => {
    const { target } = await populatedFlight();
    const before = await bookings.countDocuments();
    await service().cancel(moderator, target.id);
    expect(await bookings.countDocuments()).toBe(before);
    expect(await refunds.countDocuments()).toBe(2);
    expect(await flights.countDocuments({ _id: target._id })).toBe(1);
  });

  it('notifies the owners of affected bookings after the cancellation is saved', async () => {
    const { target, confirmed, pending, others } = await populatedFlight();
    await service().cancel(moderator, target.id);

    const stored = await notificationModel.find().lean();
    expect(stored.map((entry) => entry.userId).sort())
      .toEqual([...confirmed, ...pending].map((entry) => entry.userId.toString()).sort());
    const refundNotice = stored.find((entry) => entry.bookingId === confirmed[0]._id.toString())!;
    expect(refundNotice).toMatchObject({
      type: 'booking_cancellation', category: 'booking', title: 'Flight MS985 cancelled', eventId: target.id,
    });
    expect(refundNotice.message).toBe(
      'Flight MS985 (CAI to LHR) departing 2030-12-01 14:30 CAI local time has been cancelled by the airline. ' +
      'Your booking has been cancelled. A full (100%) refund was requested and is pending.',
    );
    expect(stored.find((entry) => entry.bookingId === pending[0]._id.toString())!.message)
      .toContain('Your unpaid reservation has been released and will not be confirmed.');
    expect(stored.some((entry) => others.some((other) => other._id.toString() === entry.bookingId))).toBe(false);
  });

  it('cancels a flight without bookings', async () => {
    const target = await flight();
    await expect(service().cancel(moderator, target.id)).resolves.toMatchObject({
      cancelledBookings: 0, refundsRequested: 0, releasedHolds: 0,
      notifications: { sent: 0, failed: 0, skippedReason: 'No affected bookings' },
    });
  });

  it.each([FlightStatus.Cancelled, FlightStatus.Departed])('rejects cancelling a %s flight with 409 and changes nothing', async (status) => {
    const target = await flight({ status });
    await booking(target._id, FlightBookingStatus.Confirmed);
    await expect(service().cancel(moderator, target.id))
      .rejects.toThrow(`Only Scheduled flights can be cancelled; this flight is ${status}`);
    expect(await refunds.countDocuments()).toBe(0);
    expect(await notificationModel.countDocuments()).toBe(0);
  });

  it('allows exactly one of several concurrent cancellations, with one refund per booking', async () => {
    const { target } = await populatedFlight();
    const results = await Promise.allSettled(Array.from({ length: 4 }, () => service().cancel(moderator, target.id)));

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    for (const result of results.filter((entry) => entry.status === 'rejected')) {
      expect((result as PromiseRejectedResult).reason).toBeInstanceOf(ConflictException);
    }
    expect(await refunds.countDocuments()).toBe(2);
    expect(await notificationModel.countDocuments()).toBe(3);
  });

  it('rolls everything back when a step fails, and a retry refunds each booking exactly once', async () => {
    const { target, confirmed } = await populatedFlight();
    // Simulate a failure after the first refund request: the whole transaction must roll back.
    let calls = 0;
    const spy = jest.spyOn(refundService, 'requestBookingRefundAmount').mockImplementation(async (...args) => {
      calls += 1;
      if (calls === 2) throw new ServiceUnavailableException('PAY-03 unavailable');
      return RefundService.prototype.requestBookingRefundAmount.apply(refundService, args);
    });

    await expect(service().cancel(moderator, target.id)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect((await flights.findById(target.id).lean())!).toMatchObject({ status: FlightStatus.Scheduled, cancelledAt: null });
    expect((await flights.findById(target.id).lean())!.cabins[0]).toMatchObject({ bookedSeats: 5, heldSeats: 2 });
    expect(await bookings.countDocuments({ status: FlightBookingStatus.Confirmed })).toBe(2);
    expect(await bookings.countDocuments({ status: FlightBookingStatus.PendingPayment })).toBe(1);
    expect(await refunds.countDocuments()).toBe(0);
    expect(await notificationModel.countDocuments()).toBe(0);
    spy.mockRestore();

    await expect(service().cancel(moderator, target.id)).resolves.toMatchObject({ refundsRequested: 2 });
    expect((await refunds.find().lean()).map((entry) => entry.bookingId.toString()).sort())
      .toEqual(confirmed.map((entry) => entry._id.toString()).sort());
  });

  it('never creates a second refund for a booking that already has one', async () => {
    const { target, confirmed } = await populatedFlight();
    // e.g. a refund recorded earlier for this booking by another workflow
    await refundService.requestRefund({
      bookingId: confirmed[0]._id, bookingType: 'flight' as never, userId: confirmed[0].userId,
      paidAmount: { value: 90100, currency: 'EGP' }, percentage: 100, reason: 'flight_cancelled_by_airline' as never,
    });
    await service().cancel(moderator, target.id);
    expect(await refunds.countDocuments({ bookingId: confirmed[0]._id })).toBe(1);
    expect(await refunds.countDocuments()).toBe(2);
  });

  it('fails closed with 503 and changes nothing when the booking integration is not registered', async () => {
    const { target } = await populatedFlight();
    await expect(service(null).cancel(moderator, target.id)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect((await flights.findById(target.id).lean())!.status).toBe(FlightStatus.Scheduled);
    expect(await bookings.countDocuments({ status: FlightBookingStatus.Confirmed })).toBe(2);
  });

  it('fails closed when a booking was paid in another currency than the platform currency (PAY-04)', async () => {
    const target = await flight();
    await booking(target._id, FlightBookingStatus.Confirmed, { totalAmount: { value: 100, currency: 'USD' } });
    await expect(service().cancel(moderator, target.id)).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect((await flights.findById(target.id).lean())!.status).toBe(FlightStatus.Scheduled);
    expect(await refunds.countDocuments()).toBe(0);
  });

  it("forbids another airline's flight, unassigned moderators, and deactivated airlines; 404 for missing flights", async () => {
    const emirates = await airline('EK');
    const ekFlight = await flight({ airlineId: emirates, flightNumber: 'EK1' });
    await expect(service().cancel(moderator, ekFlight.id)).rejects.toThrow("You can only cancel your own airline's flights");
    await expect(service().cancel(await account(UserRole.AirlineModerator), ekFlight.id)).rejects.toBeInstanceOf(ForbiddenException);
    const suspended = await airline('SV', ProviderStatus.Deactivated);
    const svFlight = await flight({ airlineId: suspended, flightNumber: 'SV1' });
    await expect(service().cancel(await account(UserRole.AirlineModerator, suspended), svFlight.id))
      .rejects.toThrow('Your airline has been deactivated and cannot cancel flights');
    await expect(service().cancel(moderator, new Types.ObjectId().toString())).rejects.toBeInstanceOf(NotFoundException);
    await expect(service().cancel(moderator, 'bad-id')).rejects.toBeInstanceOf(NotFoundException);
    expect(await flights.countDocuments({ status: FlightStatus.Cancelled })).toBe(0);
  });

  describe('cancelled flights cannot be searched, held, or confirmed', () => {
    it('is excluded by the shared bookable-flight filter used by search', async () => {
      const scheduled = await flight();
      const cancelledFlight = await flight({ flightNumber: 'MS2' });
      await service().cancel(moderator, cancelledFlight.id);
      expect((await flights.find(bookableFlightFilter(new Date())).lean()).map((entry) => entry._id.toString())).toEqual([scheduled.id]);
    });

    it('rejects new holds and confirmations, while Scheduled flights accept them', async () => {
      const target = await flight();
      const cabinId = target.cabins[0]._id.toString();
      await inventory.reserveSeats(target.id, cabinId, 3);
      await inventory.confirmHeldSeats(target.id, cabinId, 3);
      expect((await flights.findById(target.id).lean())!.cabins[0]).toMatchObject({ bookedSeats: 8, heldSeats: 2 });

      await service().cancel(moderator, target.id);
      await expect(inventory.reserveSeats(target.id, cabinId, 1)).rejects.toThrow('This flight is Cancelled and cannot be booked');
      await expect(inventory.confirmHeldSeats(target.id, cabinId, 1)).rejects.toThrow('This flight is Cancelled and cannot be booked');
      expect((await flights.findById(target.id).lean())!.cabins[0]).toMatchObject({ bookedSeats: 0, heldSeats: 0 });
    });

    it('rejects holds that exceed the remaining seats, and unknown flights or cabins', async () => {
      const target = await flight();
      const cabinId = target.cabins[0]._id.toString();
      await expect(inventory.reserveSeats(target.id, cabinId, 94)).rejects.toThrow('Not enough seats are available in this cabin');
      await expect(inventory.reserveSeats(target.id, cabinId, 93)).resolves.toBeUndefined();
      await expect(inventory.confirmHeldSeats(target.id, cabinId, 200)).rejects.toThrow('These seats are not held on this flight');
      await expect(inventory.reserveSeats(new Types.ObjectId().toString(), cabinId, 1)).rejects.toBeInstanceOf(NotFoundException);
      await expect(inventory.reserveSeats(target.id, new Types.ObjectId().toString(), 1)).rejects.toThrow('Cabin not found');
    });
  });

  it('rejects a missing confirmation at the DTO level', async () => {
    for (const body of [{}, { confirmCancellation: false }, { confirmCancellation: 'true' }, { confirmCancellation: 1 }]) {
      const errors = await validate(plainToInstance(CancelFlightDto, body, { enableImplicitConversion: true }));
      expect(errors.map((error) => error.property)).toEqual(['confirmCancellation']);
    }
    expect(await validate(plainToInstance(CancelFlightDto, { confirmCancellation: true }))).toEqual([]);
  });
});
