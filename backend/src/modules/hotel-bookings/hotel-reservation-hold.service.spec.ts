import { ConflictException } from '@nestjs/common';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { HotelReservationGuard } from './hotel-reservation.guard';
import { HotelReservationHoldService } from './hotel-reservation-hold.service';
import { HOTEL_HOLD_MS, HotelReservationService } from './hotel-reservation.service';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation, HotelReservationSchema } from './schemas/hotel-reservation.schema';
import { HotelRoomsService } from '../hotels/hotel-rooms.service';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { HotelRoom, HotelRoomSchema } from '../hotels/schemas/hotel-room.schema';

jest.setTimeout(180_000);

describe('HotelReservationHoldService (HTL-18)', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let rooms: Model<HotelRoom>;
  let reservations: Model<HotelReservation>;
  let service: HotelReservationService;
  let holds: HotelReservationHoldService;
  let roomService: HotelRoomsService;
  const clockState = { now: new Date('2026-11-20T12:00:00.000Z') };

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    connection = await mongoose.createConnection(replSet.getUri(), { dbName: 'wayora-hotel-holds' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    rooms = connection.model(HotelRoom.name, HotelRoomSchema) as Model<HotelRoom>;
    reservations = connection.model(HotelReservation.name, HotelReservationSchema) as Model<HotelReservation>;
    const users = connection.model(User.name, UserSchema) as Model<User>;
    connection.model(City.name, CitySchema);
    connection.model(Country.name, CountrySchema);
    await Promise.all([hotels, rooms, reservations].map((model) => model.createCollection()));
    await Promise.all([hotels, rooms, reservations].map((model) => model.createIndexes()));
    const cities = connection.model(City.name) as Model<City>;
    const countries = connection.model(Country.name) as Model<Country>;
    const clock = () => clockState.now;
    const guard = new HotelReservationGuard(reservations, clock);
    const currency = { getCurrency: async () => 'EGP' } as PlatformCurrencyService;
    roomService = new HotelRoomsService(new ResourceAccessPolicy(), currency, rooms, hotels, users, undefined, guard);
    service = new HotelReservationService(roomService, guard, currency, clock, reservations, hotels, rooms, cities, countries);
    holds = new HotelReservationHoldService(reservations, rooms, clock);
  });

  beforeEach(async () => {
    await Promise.all([hotels.deleteMany({}), rooms.deleteMany({}), reservations.deleteMany({})]);
    const cities = connection.model(City.name) as Model<City>;
    const countries = connection.model(Country.name) as Model<Country>;
    await Promise.all([cities.deleteMany({}), countries.deleteMany({})]);
    await countries.create({ code: 'EG', name: 'Egypt', currency: 'EGP' });
    await cities.create({ city_id: 'cairo', name: 'Cairo', country_code: 'EG' });
    clockState.now = new Date('2026-11-20T12:00:00.000Z');
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  const stay = [{ startDate: '2026-12-01', endDate: '2026-12-04' }];

  async function hotel() {
    return hotels.create({
      name: 'Nile View', address: '1 Street', cityId: 'cairo', countryCode: 'EG', description: 'Hotel',
      photos: [], starClassification: 4, amenities: ['Wi-Fi'], status: ProviderStatus.Active,
    });
  }

  async function room(hotelId: Types.ObjectId, name: string, blockedPeriods: Array<{ startDate: string; endDate: string }> = []) {
    return rooms.create({
      hotelId, name, type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 10000, currency: 'EGP',
      availabilityPeriods: stay, blockedPeriods, status: ProviderStatus.Active,
    });
  }

  it('expires one unpaid reservation and releases every room, and a retry does nothing', async () => {
    const record = await hotel();
    const first = await room(record._id, '201');
    const second = await room(record._id, '202');
    const created = await service.create(new Types.ObjectId().toString(), {
      hotelId: record.id, checkIn: '2026-12-01', checkOut: '2026-12-04',
      rooms: [
        { roomId: first.id, adults: 1, children: [] },
        { roomId: second.id, adults: 1, children: [4] },
      ],
    });
    expect(created.status).toBe(HotelReservationStatus.PendingPayment);
    expect(created.holdExpiresAt).toBe(new Date(clockState.now.getTime() + HOTEL_HOLD_MS).toISOString());
    expect(await holds.expireDueHolds()).toBe(0);

    clockState.now = new Date(clockState.now.getTime() + HOTEL_HOLD_MS);
    expect(await holds.expireDueHolds()).toBe(1);
    expect(await holds.expireDueHolds()).toBe(0);
    const stored = await reservations.findById(created.id).lean();
    expect(stored?.status).toBe(HotelReservationStatus.Expired);
    expect(stored?.expiredAt?.toISOString()).toBe(clockState.now.toISOString());
    expect((await rooms.findById(first.id).lean())?.heldStays).toEqual([]);
    expect((await rooms.findById(second.id).lean())?.heldStays).toEqual([]);
    const again = await service.create(new Types.ObjectId().toString(), {
      hotelId: record.id, checkIn: '2026-12-01', checkOut: '2026-12-04',
      rooms: [{ roomId: first.id, adults: 1, children: [] }],
    });
    expect(again.status).toBe(HotelReservationStatus.PendingPayment);
    await expect(roomService.roomsForStay(record.id, '2026-12-01', '2026-12-04')).resolves.toEqual([
      expect.objectContaining({ id: second.id }),
    ]);
  });

  it('lets only one concurrent expiration win and leaves a confirmed stay claimed', async () => {
    const record = await hotel();
    const booked = await room(record._id, '201');
    const created = await service.create(new Types.ObjectId().toString(), {
      hotelId: record.id, checkIn: '2026-12-01', checkOut: '2026-12-04',
      rooms: [{ roomId: booked.id, adults: 1, children: [] }],
    });
    clockState.now = new Date(clockState.now.getTime() + HOTEL_HOLD_MS);
    const results = await Promise.all([
      holds.expireReservation(new Types.ObjectId(created.id)),
      holds.expireReservation(new Types.ObjectId(created.id)),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect((await rooms.findById(booked.id).lean())?.heldStays).toEqual([]);

    const open = await room(record._id, '202');
    const confirmed = await service.create(new Types.ObjectId().toString(), {
      hotelId: record.id, checkIn: '2026-12-01', checkOut: '2026-12-04',
      rooms: [{ roomId: open.id, adults: 1, children: [] }],
    });
    await reservations.updateOne({ _id: confirmed.id }, { $set: { status: HotelReservationStatus.Confirmed } });
    await rooms.updateOne(
      { _id: open._id, 'heldStays.reservationId': new Types.ObjectId(confirmed.id) },
      { $set: { 'heldStays.$.holdExpiresAt': null } },
    );
    clockState.now = new Date(clockState.now.getTime() + HOTEL_HOLD_MS);
    expect(await holds.expireDueHolds()).toBe(0);
    expect((await reservations.findById(confirmed.id).lean())?.status).toBe(HotelReservationStatus.Confirmed);
    expect((await rooms.findById(open.id).lean())?.heldStays).toHaveLength(1);
    await expect(service.create(new Types.ObjectId().toString(), {
      hotelId: record.id, checkIn: '2026-12-01', checkOut: '2026-12-04',
      rooms: [{ roomId: open.id, adults: 1, children: [] }],
    })).rejects.toBeInstanceOf(ConflictException);
  });

  it('keeps the hold when one room in a multi-room reservation cannot be released', async () => {
    const record = await hotel();
    const first = await room(record._id, '201');
    const second = await room(record._id, '202');
    const created = await service.create(new Types.ObjectId().toString(), {
      hotelId: record.id, checkIn: '2026-12-01', checkOut: '2026-12-04',
      rooms: [
        { roomId: first.id, adults: 1, children: [] },
        { roomId: second.id, adults: 1, children: [] },
      ],
    });
    await rooms.deleteOne({ _id: second.id });
    clockState.now = new Date(clockState.now.getTime() + HOTEL_HOLD_MS);
    await expect(holds.expireReservation(new Types.ObjectId(created.id))).rejects.toThrow('could not all be released');
    expect((await reservations.findById(created.id).lean())?.status).toBe(HotelReservationStatus.PendingPayment);
    expect((await rooms.findById(first.id).lean())?.heldStays).toHaveLength(1);
  });

  it('rejects a blocked room and a past check-in without leaving a hold', async () => {
    const record = await hotel();
    const blocked = await room(record._id, '201', [{ startDate: '2026-12-02', endDate: '2026-12-03' }]);
    const open = await room(record._id, '202');
    const owner = new Types.ObjectId().toString();
    await expect(service.create(owner, {
      hotelId: record.id, checkIn: '2026-12-01', checkOut: '2026-12-04',
      rooms: [
        { roomId: open.id, adults: 1, children: [] },
        { roomId: blocked.id, adults: 1, children: [] },
      ],
    })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.create(owner, {
      hotelId: record.id, checkIn: '2026-11-01', checkOut: '2026-11-03',
      rooms: [{ roomId: open.id, adults: 1, children: [] }],
    })).rejects.toMatchObject({
      response: { errors: [expect.objectContaining({ field: 'checkIn', messages: ['checkIn cannot be before today'] })] },
    });
    expect(await reservations.countDocuments()).toBe(0);
    expect((await rooms.findById(open.id).lean())?.heldStays).toEqual([]);
    expect((await rooms.findById(blocked.id).lean())?.heldStays).toEqual([]);
  });

  it('allows only one of two concurrent requests to hold the same room', async () => {
    const record = await hotel();
    const booked = await room(record._id, '201');
    const body = {
      hotelId: record.id, checkIn: '2026-12-01', checkOut: '2026-12-04',
      rooms: [{ roomId: booked.id, adults: 1, children: [] }],
    };
    const attempts = await Promise.allSettled([
      service.create(new Types.ObjectId().toString(), body),
      service.create(new Types.ObjectId().toString(), body),
    ]);
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1);
    expect(await reservations.countDocuments({ status: HotelReservationStatus.PendingPayment })).toBe(1);
    expect((await rooms.findById(booked.id).lean())?.heldStays).toHaveLength(1);
  });
});
