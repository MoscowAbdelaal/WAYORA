import { NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { UserRole } from '../auth/schemas/user.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { HotelReservationReadService } from './hotel-reservation-read.service';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation, HotelReservationSchema } from './schemas/hotel-reservation.schema';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { HotelReview, HotelReviewSchema } from '../hotels/schemas/hotel-review.schema';
import { PolicyBookingType } from '../payments/dto/booking-policies.dto';
import { Payment, PaymentSchema, PaymentStatus } from '../payments/schemas/payment.schema';
import { PolicyAcceptance, PolicyAcceptanceSchema } from '../payments/schemas/policy-acceptance.schema';

describe('HotelReservationReadService (HTL-20)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let reservations: Model<HotelReservation>;
  let payments: Model<Payment>;
  let acceptances: Model<PolicyAcceptance>;
  let reviews: Model<HotelReview>;
  let service: HotelReservationReadService;
  const clock = () => new Date('2026-11-20T12:00:00.000Z');

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-hotel-reads' }).asPromise();
    hotels = connection.model<Hotel>(Hotel.name, HotelSchema) as unknown as Model<Hotel>;
    reservations = connection.model<HotelReservation>(HotelReservation.name, HotelReservationSchema) as unknown as Model<HotelReservation>;
    payments = connection.model<Payment>(Payment.name, PaymentSchema) as unknown as Model<Payment>;
    acceptances = connection.model<PolicyAcceptance>(PolicyAcceptance.name, PolicyAcceptanceSchema) as unknown as Model<PolicyAcceptance>;
    reviews = connection.model<HotelReview>(HotelReview.name, HotelReviewSchema) as unknown as Model<HotelReview>;
    service = new HotelReservationReadService(reservations, hotels, clock, undefined, payments, acceptances, reviews);
  });

  beforeEach(async () => {
    await Promise.all([
      hotels.deleteMany({}),
      reservations.deleteMany({}),
      payments.deleteMany({}),
      acceptances.deleteMany({}),
      reviews.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  const owner = new Types.ObjectId();
  const actor = user(owner, UserRole.RegisteredUser);

  it('groups the caller’s reservations by stored status and check-out date', async () => {
    const hotel = await hotels.create(hotelRecord('Nile View'));
    await reservations.create([
      stored(owner, hotel._id, 'ABCD2345', HotelReservationStatus.Confirmed, '2026-12-01', '2026-12-04'),
      stored(owner, hotel._id, 'EFGH2345', HotelReservationStatus.PendingPayment, '2026-11-19', '2026-11-21'),
      stored(owner, hotel._id, 'JKLM2345', HotelReservationStatus.Confirmed, '2026-11-18', '2026-11-20'),
      stored(owner, hotel._id, 'NPQR2345', HotelReservationStatus.Completed, '2026-12-01', '2026-12-04'),
      stored(owner, hotel._id, 'STUV2345', HotelReservationStatus.Cancelled, '2026-12-01', '2026-12-04'),
      stored(owner, hotel._id, 'WXYZ2345', HotelReservationStatus.Expired, '2026-12-01', '2026-12-04'),
      stored(new Types.ObjectId(), hotel._id, 'ABCD6789', HotelReservationStatus.Confirmed, '2026-12-01', '2026-12-04'),
    ]);

    const groups = await service.listOwn(actor);

    expect(groups.upcoming.map((item) => item.bookingReference)).toEqual(['EFGH2345', 'ABCD2345']);
    expect(groups.past.map((item) => item.bookingReference)).toEqual(['NPQR2345', 'JKLM2345']);
    expect(groups.cancelled.map((item) => item.bookingReference).sort()).toEqual(['STUV2345', 'WXYZ2345']);
    expect(groups.cancelled.map((item) => item.status).sort()).toEqual([
      HotelReservationStatus.Cancelled,
      HotelReservationStatus.Expired,
    ]);
    expect(groups.upcoming[1]).toMatchObject({
      hotelName: 'Nile View',
      city: { city_id: 'cairo', name: 'Cairo' },
      country: { code: 'EG', name: 'Egypt' },
      nights: 3,
      totalAmount: { value: 30000, currency: 'EGP' },
      rooms: [expect.objectContaining({ name: '201', adults: 1, children: [4], totalStayPrice: 30000 })],
    });
    expect(groups.upcoming[1]).not.toHaveProperty('userId');
    expect(JSON.stringify(groups)).not.toContain('OTHR2345');
  });

  it('detects only the caller’s confirmed stays that have not checked out', async () => {
    await reservations.create([
      stored(owner, new Types.ObjectId(), 'UPCA2345', HotelReservationStatus.Confirmed, '2026-12-01', '2026-12-04'),
      stored(owner, new Types.ObjectId(), 'PAST3456', HotelReservationStatus.Confirmed, '2026-11-18', '2026-11-20'),
      stored(owner, new Types.ObjectId(), 'PEND2345', HotelReservationStatus.PendingPayment, '2026-12-01', '2026-12-04'),
      stored(new Types.ObjectId(), new Types.ObjectId(), 'XTHR2345', HotelReservationStatus.Confirmed, '2026-12-01', '2026-12-04'),
    ]);

    await expect(service.hasUpcomingConfirmedBooking(owner.toString(), clock())).resolves.toBe(true);
    await reservations.deleteMany({ userId: owner });
    await reservations.create(stored(owner, new Types.ObjectId(), 'PAST5678', HotelReservationStatus.Confirmed, '2026-11-18', '2026-11-20'));
    await expect(service.hasUpcomingConfirmedBooking(owner.toString(), clock())).resolves.toBe(false);
  });

  it('returns empty groups and keeps a stored total after the room price changes', async () => {
    await expect(service.listOwn(actor)).resolves.toEqual({ upcoming: [], past: [], cancelled: [] });
    const hotel = await hotels.create(hotelRecord('Nile View'));
    const saved = await reservations.create(
      stored(owner, hotel._id, 'EFGH6789', HotelReservationStatus.Confirmed, '2026-12-01', '2026-12-04', 45000),
    );
    const detail = await service.getOne(actor, saved.id);
    expect(detail.totalAmount.value).toBe(45000);
    expect(detail.hotelName).toBe('Nile View');
    expect(detail.status).toBe(HotelReservationStatus.Confirmed);
  });

  it('returns one owned reservation and hides another user’s reservation', async () => {
    const saved = await reservations.create(
      stored(owner, new Types.ObjectId(), 'JKLM6789', HotelReservationStatus.Confirmed, '2026-12-01', '2026-12-04'),
    );
    expect((await service.getOne(actor, saved.id)).hotelName).toBeNull();
    await expect(service.getOne(user(new Types.ObjectId(), UserRole.RegisteredUser), saved.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.getOne(actor, 'not-an-id')).rejects.toBeInstanceOf(NotFoundException);
    const admin = await service.getOne(user(new Types.ObjectId(), UserRole.Administrator), saved.id);
    expect(admin.bookingReference).toBe('JKLM6789');
    expect(admin.status).toBe(HotelReservationStatus.Confirmed);
  });

  it('exposes the payment policy snapshot and gates reviews on the owner’s completed stay', async () => {
    const hotel = await hotels.create(hotelRecord('Nile View'));
    const saved = await reservations.create(
      stored(owner, hotel._id, 'PQRS6789', HotelReservationStatus.Completed, '2026-11-17', '2026-11-20'),
    );
    const booking = { bookingId: saved._id, userId: owner, bookingType: PolicyBookingType.Hotel };
    const policies = { checkInTime: '15:00', checkOutTime: '11:00', cancellationPolicy: { configured: true, version: 1, tiers: [{ daysBeforeCheckIn: 7, refundPercentage: 100 }] } };
    const receipt = await acceptances.create({
      ...booking, revision: 'revision-one', acceptedAt: clock(),
      snapshot: { bookingType: booking.bookingType, hotelId: hotel.id, hotelName: hotel.name, policies },
    });
    const payment = await payments.create({
      ...booking, acceptanceId: receipt._id, status: PaymentStatus.Succeeded,
      holdExpiresAt: saved.holdExpiresAt, amount: saved.totalAmount.value, currency: saved.totalAmount.currency,
    });
    expect(await service.getOne(actor, saved.id)).toMatchObject({
      payment: { id: payment.id, status: PaymentStatus.Succeeded },
      acceptedPolicies: policies,
      reviewStatus: 'eligible',
    });
    const review = await reviews.create({ hotelId: hotel._id, userId: owner, reservationId: saved._id, rating: 5, text: 'A lovely stay' });
    expect(await service.getOne(actor, saved.id)).toMatchObject({
      reviewStatus: 'submitted',
      review: { id: review.id, reservationId: saved.id, hotelId: hotel.id, rating: 5, text: 'A lovely stay' },
    });
    const adminDetail = await service.getOne(user(new Types.ObjectId(), UserRole.Administrator), saved.id);
    expect(adminDetail).not.toHaveProperty('reviewStatus');
    expect(adminDetail).not.toHaveProperty('review');
  });
});

function user(id: Types.ObjectId, role: UserRole): AuthenticatedUser {
  return { id: id.toString(), name: 'Guest', email: 'guest@example.com', role, mustChangePassword: false };
}

function hotelRecord(name: string) {
  return {
    name, address: '1 Street', cityId: 'cairo', countryCode: 'EG', description: 'Hotel',
    photos: [], starClassification: 4, amenities: ['Wi-Fi'],
  };
}

function stored(
  userId: Types.ObjectId,
  hotelId: Types.ObjectId,
  bookingReference: string,
  status: HotelReservationStatus,
  checkIn: string,
  checkOut: string,
  total = 30000,
) {
  return {
    bookingReference,
    userId,
    hotelId,
    cityId: 'cairo',
    cityName: 'Cairo',
    countryCode: 'EG',
    countryName: 'Egypt',
    checkIn,
    checkOut,
    nights: 3,
    rooms: [{
      roomId: new Types.ObjectId(), name: '201', type: 'Double', beds: 1, maxOccupancy: 2,
      adults: 1, children: [4], pricePerNight: 10000, currency: 'EGP', totalStayPrice: total,
    }],
    status,
    totalAmount: { value: total, currency: 'EGP' },
    holdExpiresAt: new Date('2026-11-20T12:10:00.000Z'),
  };
}
