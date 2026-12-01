import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { MediaUploadService } from '../media/media-upload.service';
import { HotelsService } from '../hotels/hotels.service';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { HotelReview, HotelReviewSchema } from '../hotels/schemas/hotel-review.schema';
import { HotelReservationCompletionService } from './hotel-reservation-completion.service';
import { HotelReviewService } from './hotel-review.service';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation, HotelReservationSchema } from './schemas/hotel-reservation.schema';

jest.setTimeout(180_000);

describe('HotelReviewService (HTL-23)', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let reservations: Model<HotelReservation>;
  let reviews: Model<HotelReview>;
  let users: Model<User>;
  let service: HotelReviewService;
  const now = new Date('2026-11-20T12:00:00.000Z');

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    connection = await mongoose.createConnection(replSet.getUri(), { dbName: 'wayora-hotel-reviews' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    reservations = connection.model(HotelReservation.name, HotelReservationSchema) as Model<HotelReservation>;
    reviews = connection.model(HotelReview.name, HotelReviewSchema) as Model<HotelReview>;
    users = connection.model(User.name, UserSchema) as Model<User>;
    await Promise.all([hotels, reservations, reviews, users].map((model) => model.createCollection()));
    await Promise.all([hotels, reservations, reviews, users].map((model) => model.createIndexes()));
    const completion = new HotelReservationCompletionService(reservations, () => now);
    service = new HotelReviewService(completion, reservations, reviews, hotels, users, new ResourceAccessPolicy());
  });

  beforeEach(async () => {
    await Promise.all([hotels.deleteMany({}), reservations.deleteMany({}), reviews.deleteMany({}), users.deleteMany({})]);
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  it('accepts one rating for a completed stay, then updates the hotel average on edit and delete', async () => {
    const hotel = await hotels.create(hotelRecord());
    const owner = new Types.ObjectId();
    const first = await reservations.create(stay(owner, hotel._id, 'ABCD2345', HotelReservationStatus.Confirmed, '2026-11-18', '2026-11-20'));
    const second = await reservations.create(stay(owner, hotel._id, 'EFGH2345', HotelReservationStatus.Completed, '2026-11-01', '2026-11-08'));
    const guest = actor(owner.toString());

    const created = await service.create(guest, first.id, { rating: 5, text: '  Quiet and clean  ' });
    expect(created).toMatchObject({ reservationId: first.id, hotelId: hotel.id, rating: 5, text: 'Quiet and clean' });
    expect(created).not.toHaveProperty('userId');
    expect((await reservations.findById(first.id))?.status).toBe(HotelReservationStatus.Completed);
    await expect(service.create(guest, first.id, { rating: 4 })).rejects.toBeInstanceOf(ConflictException);
    expect(await reviews.countDocuments({ reservationId: first._id })).toBe(1);

    const other = await service.create(guest, second.id, { rating: 4 });
    expect((await hotels.findById(hotel.id))?.toObject()).toMatchObject({ averageRating: 4.5, reviewCount: 2 });
    const listing = new HotelsService({} as MediaUploadService, new ResourceAccessPolicy(), hotels, undefined, undefined, undefined, reviews);
    const newestPage = await listing.listReviews(hotel.id, { page: 1, limit: 1 });
    expect(newestPage).toMatchObject({ averageRating: 4.5, reviewCount: 2, total: 2, page: 1, limit: 1, totalPages: 2 });
    expect(newestPage.items).toEqual([expect.objectContaining({ id: other.id, rating: 4, text: '' })]);
    expect(JSON.stringify(newestPage)).not.toMatch(/userId|reservationId/);

    const edited = await service.update(guest, other.id, { rating: 2, text: '' });
    expect(edited.text).toBe('');
    expect((await hotels.findById(hotel.id))?.toObject()).toMatchObject({ averageRating: 3.5, reviewCount: 2 });
    expect(await listing.listReviews(hotel.id, { page: 1, limit: 10 })).toMatchObject({ averageRating: 3.5, reviewCount: 2 });

    await expect(service.remove(guest, created.id)).resolves.toEqual({ deleted: true });
    expect((await hotels.findById(hotel.id))?.toObject()).toMatchObject({ averageRating: 2, reviewCount: 1 });
    await expect(service.remove({ ...guest, role: UserRole.Administrator }, other.id)).resolves.toEqual({ deleted: true });
    expect((await hotels.findById(hotel.id))?.toObject()).toMatchObject({ averageRating: null, reviewCount: 0 });
    expect(await reviews.countDocuments({ hotelId: hotel._id })).toBe(0);
    await expect(listing.listReviews(hotel.id, { page: 1, limit: 10 })).resolves.toEqual({
      averageRating: null, reviewCount: 0, items: [], total: 0, page: 1, limit: 10, totalPages: 0,
    });
  });

  it('rejects another user, a stay that is not complete, and an invalid rating or review', async () => {
    const hotel = await hotels.create(hotelRecord());
    const owner = new Types.ObjectId();
    const future = await reservations.create(stay(owner, hotel._id, 'JKLM2345', HotelReservationStatus.Confirmed, '2026-12-01', '2026-12-04'));
    const completed = await reservations.create(stay(owner, hotel._id, 'NPQR2345', HotelReservationStatus.Completed, '2026-11-01', '2026-11-08'));
    const guest = actor(owner.toString());
    const stranger = actor(new Types.ObjectId().toString());

    await expect(service.create(guest, future.id, { rating: 5 })).rejects.toBeInstanceOf(ConflictException);
    expect((await reservations.findById(future.id))?.status).toBe(HotelReservationStatus.Confirmed);
    await expect(service.create(stranger, completed.id, { rating: 5 })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.create(guest, completed.id, { rating: 1.5 })).rejects.toMatchObject({ response: { errors: [{ field: 'rating' }] } });
    await expect(service.create(guest, completed.id, { rating: 5, text: 'a'.repeat(1001) })).rejects.toMatchObject({ response: { errors: [{ field: 'text' }] } });
    await expect(service.create({ ...guest, role: UserRole.HotelModerator }, completed.id, { rating: 5 })).rejects.toBeInstanceOf(ForbiddenException);

    const saved = await service.create(guest, completed.id, { rating: 5 });
    await expect(service.update(stranger, saved.id, { rating: 1 })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.update(guest, saved.id, {})).rejects.toMatchObject({ response: { errors: [{ field: 'body' }] } });
    await expect(service.remove(stranger, saved.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove({ ...guest, role: UserRole.HotelModerator }, saved.id)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await reviews.countDocuments({})).toBe(1);
  });

  it('keeps one review and a matching average when two reviews are submitted together', async () => {
    const hotel = await hotels.create(hotelRecord());
    const owner = new Types.ObjectId();
    const reservation = await reservations.create(stay(owner, hotel._id, 'STUV2345', HotelReservationStatus.Completed, '2026-11-01', '2026-11-08'));
    const other = await reservations.create(stay(owner, hotel._id, 'WXYZ2345', HotelReservationStatus.Completed, '2026-11-02', '2026-11-09'));
    const guest = actor(owner.toString());

    const [first, second] = await Promise.allSettled([
      service.create(guest, reservation.id, { rating: 5 }),
      service.create(guest, reservation.id, { rating: 1 }),
    ]);
    const outcomes = [first, second];
    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.filter((outcome) => outcome.status === 'rejected')).toHaveLength(1);
    expect(await reviews.countDocuments({ reservationId: reservation._id })).toBe(1);

    await Promise.all([
      service.create(guest, other.id, { rating: 3 }),
      service.create(guest, reservation.id, { rating: 4 }).catch((error: unknown) => {
        if (!(error instanceof ConflictException)) throw error;
      }),
    ]);
    const stored = await hotels.findById(hotel.id);
    const [stats] = await reviews.aggregate<{ averageRating: number; reviewCount: number }>([
      { $match: { hotelId: hotel._id } },
      { $group: { _id: null, averageRating: { $avg: '$rating' }, reviewCount: { $sum: 1 } } },
    ]);
    expect(stored?.reviewCount).toBe(stats.reviewCount);
    expect(stored?.averageRating).toBe(Math.round(stats.averageRating * 10) / 10);
    expect(stored?.reviewCount).toBe(2);
  });

  it('saves one reply for the assigned hotel and returns it with the review', async () => {
    const hotel = await hotels.create(hotelRecord());
    const otherHotel = await hotels.create({ ...hotelRecord(), name: 'Desert Inn' });
    const owner = new Types.ObjectId();
    const guest = actor(owner.toString());
    const ownStay = await reservations.create(stay(owner, hotel._id, 'ABCD6789', HotelReservationStatus.Completed, '2026-11-01', '2026-11-08'));
    const otherStay = await reservations.create(stay(owner, otherHotel._id, 'EFGH6789', HotelReservationStatus.Completed, '2026-11-01', '2026-11-08'));
    const review = await service.create(guest, ownStay.id, { rating: 5, text: 'Quiet' });
    const otherReview = await service.create(guest, otherStay.id, { rating: 4, text: 'Fine' });
    const assigned = await moderatorAccount(hotel._id);
    const outsider = await moderatorAccount(otherHotel._id);
    const unassigned = await moderatorAccount(null);

    const saved = await service.reply(moderator(assigned.id), review.id, { text: '  Thank you  ' });
    expect(saved).toMatchObject({ reviewId: review.id, text: 'Thank you' });
    expect(saved).not.toHaveProperty('moderatorId');
    expect((await reviews.findById(review.id))?.reply?.moderatorId.toString()).toBe(assigned.id);

    const listing = new HotelsService({} as MediaUploadService, new ResourceAccessPolicy(), hotels, undefined, undefined, undefined, reviews);
    const page = await listing.listReviews(hotel.id, { page: 1, limit: 10 });
    expect(page.items).toEqual([expect.objectContaining({
      id: review.id,
      reply: { text: 'Thank you', createdAt: saved.createdAt },
    })]);
    expect(JSON.stringify(page)).not.toMatch(/moderatorId|userId|reservationId/);

    await expect(service.reply(moderator(assigned.id), review.id, { text: 'Again' })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.reply(moderator(outsider.id), review.id, { text: 'Not yours' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.reply(moderator(unassigned.id), otherReview.id, { text: 'No hotel' })).rejects.toBeInstanceOf(ForbiddenException);
    expect((await reviews.findById(review.id))?.reply?.text).toBe('Thank you');
    expect((await reviews.findById(otherReview.id))?.reply ?? null).toBeNull();
  });

  it('rejects an unauthorized caller and an invalid review reference', async () => {
    const hotel = await hotels.create(hotelRecord());
    const owner = new Types.ObjectId();
    const reservation = await reservations.create(stay(owner, hotel._id, 'JKLM6789', HotelReservationStatus.Completed, '2026-11-01', '2026-11-08'));
    const review = await service.create(actor(owner.toString()), reservation.id, { rating: 5 });
    const assigned = await moderatorAccount(hotel._id);

    await expect(service.reply(actor(assigned.id), review.id, { text: 'Hi' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.reply(moderator(assigned.id), 'not-an-id', { text: 'Hi' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.reply(moderator(assigned.id), new Types.ObjectId().toString(), { text: 'Hi' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.reply(moderator(assigned.id), review.id, { text: '   ' })).rejects.toMatchObject({ response: { errors: [{ field: 'text' }] } });
    await expect(service.reply(moderator(assigned.id), review.id, { text: 'a'.repeat(1001) })).rejects.toMatchObject({ response: { errors: [{ field: 'text' }] } });
    expect((await reviews.findById(review.id))?.reply ?? null).toBeNull();
  });

  function moderatorAccount(hotelId: Types.ObjectId | null) {
    return users.create({
      name: 'Moderator',
      email: `${new Types.ObjectId().toString()}@example.com`,
      passwordHash: 'hash',
      role: UserRole.HotelModerator,
      termsAndPrivacyConsent: true,
      assignedProviderId: hotelId,
    });
  }
});

function actor(id: string): AuthenticatedUser {
  return { id, name: 'Guest', email: 'guest@example.com', role: UserRole.RegisteredUser, mustChangePassword: false };
}

function moderator(id: string): AuthenticatedUser {
  return { id, name: 'Moderator', email: 'moderator@example.com', role: UserRole.HotelModerator, mustChangePassword: false };
}

function hotelRecord() {
  return {
    name: 'Nile View', address: '1 Street', cityId: 'cairo', countryCode: 'EG', description: 'Hotel',
    photos: [], starClassification: 4, amenities: ['Wi-Fi'],
  };
}

function stay(
  userId: Types.ObjectId,
  hotelId: Types.ObjectId,
  bookingReference: string,
  status: HotelReservationStatus,
  checkIn: string,
  checkOut: string,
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
    nights: 2,
    rooms: [{
      roomId: new Types.ObjectId(), name: '201', type: 'Double', beds: 1, maxOccupancy: 2,
      adults: 1, children: [], pricePerNight: 10000, currency: 'EGP', totalStayPrice: 20000,
    }, {
      roomId: new Types.ObjectId(), name: '202', type: 'Double', beds: 1, maxOccupancy: 2,
      adults: 1, children: [4], pricePerNight: 10000, currency: 'EGP', totalStayPrice: 20000,
    }],
    status,
    totalAmount: { value: 40000, currency: 'EGP' },
    holdExpiresAt: new Date('2026-11-20T12:10:00.000Z'),
    ...(status === HotelReservationStatus.Completed ? { completedAt: new Date('2026-11-08T00:00:00.000Z') } : {}),
  };
}
