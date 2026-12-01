import { BadRequestException, ConflictException } from '@nestjs/common';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { CreateHotelReservationDto } from './dto/create-hotel-reservation.dto';
import { HotelReservationGuard } from './hotel-reservation.guard';
import { HOTEL_HOLD_MS, HotelReservationService } from './hotel-reservation.service';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation, HotelReservationSchema } from './schemas/hotel-reservation.schema';
import { HotelRoomsService } from '../hotels/hotel-rooms.service';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { HotelRoom, HotelRoomSchema } from '../hotels/schemas/hotel-room.schema';

jest.setTimeout(180_000);

describe('HotelReservationService (HTL-16)', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let rooms: Model<HotelRoom>;
  let reservations: Model<HotelReservation>;
  let users: Model<User>;
  let service: HotelReservationService;
  let roomService: HotelRoomsService;
  let guard: HotelReservationGuard;
  const clockState = { now: new Date('2026-11-20T12:00:00.000Z') };

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
    connection = await mongoose.createConnection(replSet.getUri(), { dbName: 'wayora-hotel-reservations' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    rooms = connection.model(HotelRoom.name, HotelRoomSchema) as Model<HotelRoom>;
    reservations = connection.model(HotelReservation.name, HotelReservationSchema) as Model<HotelReservation>;
    users = connection.model(User.name, UserSchema) as Model<User>;
    connection.model(City.name, CitySchema);
    connection.model(Country.name, CountrySchema);
    await Promise.all([hotels, rooms, reservations].map((model) => model.createCollection()));
    await Promise.all([hotels, rooms, reservations].map((model) => model.createIndexes()));
  });

  beforeEach(async () => {
    await Promise.all([hotels.deleteMany({}), rooms.deleteMany({}), reservations.deleteMany({}), users.deleteMany({})]);
    const cities = connection.model(City.name) as Model<City>;
    const countries = connection.model(Country.name) as Model<Country>;
    await Promise.all([cities.deleteMany({}), countries.deleteMany({})]);
    await countries.create({ code: 'EG', name: 'Egypt', currency: 'EGP' });
    await cities.create({ city_id: 'cairo', name: 'Cairo', country_code: 'EG' });
    clockState.now = new Date('2026-11-20T12:00:00.000Z');
    const clock = () => clockState.now;
    guard = new HotelReservationGuard(reservations, clock);
    const currency = { getCurrency: async () => 'EGP' } as PlatformCurrencyService;
    roomService = new HotelRoomsService(new ResourceAccessPolicy(), currency, rooms, hotels, users, undefined, guard);
    service = new HotelReservationService(roomService, guard, currency, clock, reservations, hotels, rooms, cities, countries);
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  const stay = [{ startDate: '2026-12-01', endDate: '2026-12-04' }];

  async function hotel(status = ProviderStatus.Active) {
    return hotels.create({
      name: 'Nile View', address: '1 Street', cityId: 'cairo', countryCode: 'EG', description: 'Hotel',
      photos: [], starClassification: 4, amenities: ['Wi-Fi'], status,
    });
  }

  async function room(hotelId: Types.ObjectId, name: string, maxOccupancy: number, pricePerNight: number, periods = stay, blockedPeriods: Array<{ startDate: string; endDate: string }> = []) {
    return rooms.create({
      hotelId, name, type: 'Double', beds: 1, maxOccupancy, pricePerNight, currency: 'EGP',
      availabilityPeriods: periods, blockedPeriods, status: ProviderStatus.Active,
    });
  }

  function request(hotelId: string, roomAssignments: Array<{ roomId: string; adults: number; children: number[] }>, overrides: Partial<CreateHotelReservationDto> = {}): CreateHotelReservationDto {
    return { hotelId, checkIn: '2026-12-01', checkOut: '2026-12-04', rooms: roomAssignments, ...overrides };
  }

  it('holds every selected room, snapshots the server total, and ignores a client user or total', async () => {
    const record = await hotel();
    const small = await room(record._id, '201', 2, 10000);
    const large = await room(record._id, '202', 3, 15000);
    const owner = new Types.ObjectId().toString();
    const result = await service.create(owner, {
      ...request(record.id, [
        { roomId: small.id, adults: 1, children: [4] },
        { roomId: large.id, adults: 2, children: [] },
      ]),
      total: 1,
      userId: new Types.ObjectId().toString(),
    } as CreateHotelReservationDto);

    expect(result.status).toBe(HotelReservationStatus.PendingPayment);
    expect(result.nights).toBe(3);
    expect(result.totalAmount).toEqual({ value: 75000, currency: 'EGP' });
    expect(result.rooms.map((item) => item.totalStayPrice)).toEqual([30000, 45000]);
    expect(result.city).toEqual({ city_id: 'cairo', name: 'Cairo' });
    expect(result.country).toEqual({ code: 'EG', name: 'Egypt' });
    expect(result.holdExpiresAt).toBe(new Date(clockState.now.getTime() + HOTEL_HOLD_MS).toISOString());
    expect(result).not.toHaveProperty('userId');
    expect(result.rooms[0]).not.toHaveProperty('city');
    const stored = await reservations.findById(result.id).lean();
    expect(stored?.userId.toString()).toBe(owner);
    expect(stored?.status).toBe(HotelReservationStatus.PendingPayment);
    await rooms.updateOne({ _id: small._id }, { $set: { pricePerNight: 1 } });
    expect((await reservations.findById(result.id).lean())?.totalAmount.value).toBe(75000);
    await expect(roomService.roomsForStay(record.id, '2026-12-01', '2026-12-04')).resolves.toEqual([]);
    await expect(guard.activeOverlapStatus(small.id, '2026-12-01', '2026-12-02')).resolves.toBe('Pending Payment');
  });

  it('rejects occupancy mistakes, missing adults, another hotel\'s room, and unavailable rooms', async () => {
    const record = await hotel();
    const other = await hotel();
    const tight = await room(record._id, '201', 2, 10000);
    const foreign = await room(other._id, '301', 2, 10000);
    const blocked = await room(record._id, '202', 2, 10000, stay, [{ startDate: '2026-12-02', endDate: '2026-12-03' }]);
    const partial = await room(record._id, '203', 2, 10000, [{ startDate: '2026-12-01', endDate: '2026-12-02' }]);
    const owner = new Types.ObjectId().toString();

    await expect(rejected(owner, request(record.id, [{ roomId: tight.id, adults: 2, children: [1] }]))).resolves.toEqual([
      { field: 'rooms.0', messages: ['This room holds at most 2 guests'] },
    ]);
    await expect(rejected(owner, request(record.id, [{ roomId: tight.id, adults: 0, children: [4] }]))).resolves.toEqual([
      { field: 'rooms', messages: ['A reservation needs at least one adult'] },
    ]);
    await expect(rejected(owner, request(record.id, [{ roomId: tight.id, adults: 1, children: [18] }]))).resolves.toEqual([
      { field: 'rooms.0.children', messages: ['Each child must be a whole number of years from 0 through 17'] },
    ]);
    await expect(rejected(owner, request(record.id, [{ roomId: foreign.id, adults: 1, children: [] }]))).resolves.toEqual([
      { field: 'rooms.0.roomId', messages: ['Room was not found in this hotel'] },
    ]);
    await expect(service.create(owner, request(record.id, [{ roomId: blocked.id, adults: 1, children: [] }]))).rejects.toBeInstanceOf(ConflictException);
    await expect(service.create(owner, request(record.id, [{ roomId: partial.id, adults: 1, children: [] }]))).rejects.toBeInstanceOf(ConflictException);
    expect(await reservations.countDocuments()).toBe(0);
  });

  it('replays concurrent and late retries of a keyed hold without adding any room claims', async () => {
    const record = await hotel();
    const first = await room(record._id, '201', 2, 10000);
    const second = await room(record._id, '202', 2, 10000);
    const owner = new Types.ObjectId().toString();
    const input = request(record.id, [
      { roomId: first.id, adults: 1, children: [0] },
      { roomId: second.id, adults: 1, children: [17] },
    ]);

    const [hold, retry] = await Promise.all([
      service.create(owner, input, 'checkout-attempt-1'),
      service.create(owner, input, 'checkout-attempt-1'),
    ]);
    expect(retry).toEqual(hold);
    expect(await reservations.countDocuments()).toBe(1);
    const inventory = await rooms.find({ hotelId: record._id }).lean();
    expect(inventory.map((room) => room.heldStays.map((stay) => String(stay.reservationId)))).toEqual([[hold.id], [hold.id]]);
    await expect(service.create(owner, { ...input, rooms: [input.rooms[0]] }, 'checkout-attempt-1'))
      .rejects.toThrow('already used for a different reservation request');

    clockState.now = new Date(clockState.now.getTime() + HOTEL_HOLD_MS);
    await expect(service.create(owner, input, 'checkout-attempt-1')).resolves.toEqual(hold);
    const fresh = await service.create(owner, input, 'checkout-attempt-2');
    expect(fresh.id).not.toBe(hold.id);
    expect(await reservations.countDocuments()).toBe(2);
  });

  it('rejects the whole request when one room conflicts and releases the hold after it expires', async () => {
    const record = await hotel();
    const first = await room(record._id, '201', 2, 10000);
    const second = await room(record._id, '202', 2, 10000);
    const owner = new Types.ObjectId().toString();
    await service.create(owner, request(record.id, [{ roomId: first.id, adults: 1, children: [] }]));
    await expect(service.create(owner, request(record.id, [
      { roomId: second.id, adults: 1, children: [] },
      { roomId: first.id, adults: 1, children: [] },
    ]))).rejects.toBeInstanceOf(ConflictException);
    expect(await reservations.countDocuments()).toBe(1);
    expect((await rooms.findById(second.id).lean())?.heldStays ?? []).toEqual([]);

    clockState.now = new Date(clockState.now.getTime() + HOTEL_HOLD_MS);
    const again = await service.create(new Types.ObjectId().toString(), request(record.id, [{ roomId: first.id, adults: 1, children: [] }]));
    expect(again.status).toBe(HotelReservationStatus.PendingPayment);
    await expect(guard.activeOverlapStatus(first.id, '2026-12-03', '2026-12-04')).resolves.toBe('Pending Payment');
  });

  it('keeps a confirmed stay claimed and lets only one concurrent hold win', async () => {
    const record = await hotel();
    const booked = await room(record._id, '201', 2, 10000);
    const owner = new Types.ObjectId().toString();
    await reservations.create({
      bookingReference: 'HTL23456',
      userId: new Types.ObjectId(owner),
      hotelId: record._id,
      cityId: 'cairo',
      cityName: 'Cairo',
      countryCode: 'EG',
      countryName: 'Egypt',
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      nights: 3,
      rooms: [{
        roomId: booked._id, name: '201', type: 'Double', beds: 1, maxOccupancy: 2, adults: 1, children: [],
        pricePerNight: 10000, currency: 'EGP', totalStayPrice: 30000,
      }],
      status: HotelReservationStatus.Confirmed,
      totalAmount: { value: 30000, currency: 'EGP' },
      holdExpiresAt: clockState.now,
    });
    await expect(service.create(owner, request(record.id, [{ roomId: booked.id, adults: 1, children: [] }]))).rejects.toBeInstanceOf(ConflictException);
    await expect(guard.activeOverlapStatus(booked.id, '2026-12-01', '2026-12-02')).resolves.toBe('Confirmed');

    const open = await room(record._id, '202', 2, 10000);
    const attempts = await Promise.allSettled([
      service.create(owner, request(record.id, [{ roomId: open.id, adults: 1, children: [] }])),
      service.create(new Types.ObjectId().toString(), request(record.id, [{ roomId: open.id, adults: 1, children: [] }])),
    ]);
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1);
    expect(await reservations.countDocuments({ status: HotelReservationStatus.PendingPayment })).toBe(1);
  });

  it('rejects a reversed stay before pricing and a deactivated hotel', async () => {
    const record = await hotel(ProviderStatus.Deactivated);
    const owner = new Types.ObjectId().toString();
    const lookup = jest.spyOn(roomService, 'freeRoomsForHotels');
    await expect(rejected(owner, request(record.id, [{ roomId: new Types.ObjectId().toString(), adults: 1, children: [] }], { checkOut: '2026-12-01' }))).resolves.toEqual([
      { field: 'checkOut', messages: ['checkOut must be after checkIn'] },
    ]);
    expect(lookup).not.toHaveBeenCalled();
    await expect(service.create(owner, request(record.id, [{ roomId: new Types.ObjectId().toString(), adults: 1, children: [] }]))).rejects.toBeInstanceOf(ConflictException);
  });

  async function rejected(userId: string, input: CreateHotelReservationDto) {
    try {
      await service.create(userId, input);
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      return ((error as BadRequestException).getResponse() as { errors: unknown }).errors;
    }
    throw new Error('expected a bad request');
  }
});
