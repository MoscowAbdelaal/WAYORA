import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { HotelModeratorReservationService } from './hotel-moderator-reservation.service';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation, HotelReservationSchema } from './schemas/hotel-reservation.schema';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';

describe('HotelModeratorReservationService (HTL-22)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let users: Model<User>;
  let reservations: Model<HotelReservation>;
  let service: HotelModeratorReservationService;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-hotel-moderator-reservations' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    users = connection.model(User.name, UserSchema) as Model<User>;
    reservations = connection.model(HotelReservation.name, HotelReservationSchema) as Model<HotelReservation>;
    service = new HotelModeratorReservationService(new ResourceAccessPolicy(), reservations, hotels, users);
  });

  beforeEach(async () => {
    await Promise.all([hotels.deleteMany({}), users.deleteMany({}), reservations.deleteMany({})]);
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  it('returns the assigned hotel’s current reservations and no guest account', async () => {
    const hotel = await hotels.create(hotelRecord('Nile View'));
    const other = await hotels.create(hotelRecord('Other View'));
    const moderator = await users.create(account(hotel._id));
    const guest = await users.create({ ...account(null), name: 'Traveler Moscow' });
    await reservations.create([
      stored(hotel._id, 'WXYZ2345', HotelReservationStatus.Confirmed, '2026-12-04', '2026-12-06', 2, [5], guest._id),
      stored(hotel._id, 'ABCD2345', HotelReservationStatus.Expired, '2026-12-01', '2026-12-03', 1, []),
      stored(other._id, 'EFGH2345', HotelReservationStatus.Confirmed, '2026-12-01', '2026-12-03', 1, []),
    ]);

    const result = await service.list(actor(moderator.id), hotel.id);

    expect(result.items.map((item) => item.bookingReference)).toEqual(['ABCD2345', 'WXYZ2345']);
    expect(result.items.map((item) => item.status)).toEqual([
      HotelReservationStatus.Expired,
      HotelReservationStatus.Confirmed,
    ]);
    expect(result.items[1].rooms).toEqual([
      expect.objectContaining({ name: '201', adults: 2, children: [5] }),
    ]);
    expect(result.items[1]).toMatchObject({ guestName: 'Traveler Moscow', checkIn: '2026-12-04', checkOut: '2026-12-06' });
    expect(JSON.stringify(result)).not.toMatch(/userId|email|paymentId|traveler@example.com/);
    expect(JSON.stringify(result)).not.toContain('EFGH2345');
  });

  it('returns an empty list for an assigned hotel with no reservations', async () => {
    const hotel = await hotels.create(hotelRecord('Nile View'));
    const moderator = await users.create(account(hotel._id));
    await expect(service.list(actor(moderator.id), hotel.id)).resolves.toEqual({ items: [] });
  });

  it('rejects another hotel, a missing assignment, and a missing hotel', async () => {
    const hotel = await hotels.create(hotelRecord('Nile View'));
    const other = await hotels.create(hotelRecord('Other View'));
    const moderator = await users.create(account(hotel._id));
    const unassigned = await users.create(account(null));
    await expect(service.list(actor(moderator.id), other.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.list(actor(unassigned.id), hotel.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.list(actor(moderator.id), new Types.ObjectId().toString())).rejects.toBeInstanceOf(ForbiddenException);
    await hotels.deleteOne({ _id: hotel._id });
    await expect(service.list(actor(moderator.id), hotel.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.list({ ...actor(moderator.id), role: UserRole.RegisteredUser }, hotel.id)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

function actor(id: string): AuthenticatedUser {
  return { id, name: 'Mod', email: 'mod@example.com', role: UserRole.HotelModerator, mustChangePassword: false };
}

function account(hotelId: Types.ObjectId | null) {
  return {
    name: 'Moderator',
    email: `${new Types.ObjectId()}@example.com`,
    passwordHash: 'hash',
    role: UserRole.HotelModerator,
    termsAndPrivacyConsent: true,
    assignedProviderId: hotelId,
  };
}

function hotelRecord(name: string) {
  return {
    name, address: '1 Street', cityId: 'cairo', countryCode: 'EG', description: 'Hotel',
    photos: [], starClassification: 4, amenities: ['Wi-Fi'],
  };
}

function stored(
  hotelId: Types.ObjectId,
  bookingReference: string,
  status: HotelReservationStatus,
  checkIn: string,
  checkOut: string,
  adults: number,
  children: number[],
  userId = new Types.ObjectId(),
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
      roomId: new Types.ObjectId(), name: '201', type: 'Double', beds: 1, maxOccupancy: 3,
      adults, children, pricePerNight: 10000, currency: 'EGP', totalStayPrice: 20000,
    }],
    status,
    totalAmount: { value: 20000, currency: 'EGP' },
    holdExpiresAt: new Date('2026-11-20T12:10:00.000Z'),
  };
}
