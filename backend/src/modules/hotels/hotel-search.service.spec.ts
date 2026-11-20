import { BadRequestException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { SearchHotelsQueryDto } from './dto/search-hotels-query.dto';
import { HotelRoomsService } from './hotel-rooms.service';
import { HotelSearchService } from './hotel-search.service';
import { Hotel, HotelSchema } from './schemas/hotel.schema';
import { HotelRoom, HotelRoomSchema } from './schemas/hotel-room.schema';

jest.setTimeout(120_000);

describe('HotelSearchService (HTL-11)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let rooms: Model<HotelRoom>;
  let service: HotelSearchService;
  let reservationGuard: { activeOverlapStatus: jest.Mock };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-hotel-search-test' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    rooms = connection.model(HotelRoom.name, HotelRoomSchema) as Model<HotelRoom>;
    connection.model(City.name, CitySchema);
    connection.model(Country.name, CountrySchema);
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    const cities = connection.model(City.name) as Model<City>;
    const countries = connection.model(Country.name) as Model<Country>;
    await countries.create([
      { code: 'EG', name: 'Egypt', currency: 'EGP' },
      { code: 'AE', name: 'United Arab Emirates', currency: 'AED' },
    ]);
    await cities.create([
      { city_id: 'cairo', name: 'Cairo', country_code: 'EG' },
      { city_id: 'alexandria', name: 'Alexandria', country_code: 'EG' },
      { city_id: 'dubai', name: 'Dubai', country_code: 'AE' },
    ]);
    reservationGuard = { activeOverlapStatus: jest.fn().mockResolvedValue(undefined) };
    const roomService = new HotelRoomsService(
      new ResourceAccessPolicy(),
      { getCurrency: async () => 'EGP' } as PlatformCurrencyService,
      rooms,
      hotels,
      undefined,
      undefined,
      reservationGuard as never,
    );
    service = new HotelSearchService(
      roomService,
      () => new Date('2026-11-20T12:00:00.000Z'),
      hotels,
      cities,
      countries,
    );
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  const stay = { startDate: '2026-12-01', endDate: '2026-12-04' };

  async function hotel(name: string, cityId: string, countryCode: string, status = ProviderStatus.Active) {
    return hotels.create({
      name, address: '1 Street', cityId, countryCode, description: `${name} stay`, photos: [],
      starClassification: 4, amenities: ['Wi-Fi'], status,
    });
  }

  async function room(
    hotelId: Types.ObjectId,
    name: string,
    maxOccupancy: number,
    periods: Array<{ startDate: string; endDate: string }> = [stay],
    extra: { status?: ProviderStatus; blockedPeriods?: Array<{ startDate: string; endDate: string }> } = {},
  ) {
    return rooms.create({
      hotelId, name, type: 'Double', beds: 1, maxOccupancy, pricePerNight: 10000, currency: 'EGP',
      availabilityPeriods: periods,
      blockedPeriods: extra.blockedPeriods ?? [],
      status: extra.status ?? ProviderStatus.Active,
    });
  }

  function query(overrides: Partial<SearchHotelsQueryDto> = {}): SearchHotelsQueryDto {
    return { cityId: 'cairo', checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 2, page: 1, limit: 10, ...overrides };
  }

  it('returns active hotels whose free rooms cover the stay, guest count, and room count', async () => {
    const cairo = await hotel('Nile View', 'cairo', 'EG');
    const inactive = await hotel('Closed House', 'cairo', 'EG', ProviderStatus.Deactivated);
    const dubai = await hotel('Marina', 'dubai', 'AE');
    await room(cairo._id, '201', 2);
    await room(inactive._id, '101', 4);
    await room(dubai._id, '301', 4);

    const result = await service.search(query());

    expect(result.items.map((item) => item.name)).toEqual(['Nile View']);
    expect(result.items[0]).toMatchObject({
      city: { city_id: 'cairo', name: 'Cairo' },
      country: { code: 'EG', name: 'Egypt' },
      availableRoomCount: 1,
    });
    expect(result).toMatchObject({
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
      criteria: { city: { city_id: 'cairo', name: 'Cairo' }, checkIn: '2026-12-01', checkOut: '2026-12-04', guests: 2, rooms: 1 },
    });
    expect(JSON.stringify(result)).not.toMatch(/userId|reservation|Confirmed|Pending Payment/);
    expect(result.criteria.country).toBeUndefined();
  });

  it('defaults the room count to one and enforces occupancy across the requested rooms', async () => {
    const fit = await hotel('Fit', 'cairo', 'EG');
    const tooSmall = await hotel('Too Small', 'cairo', 'EG');
    const needsTwo = await hotel('Needs Two', 'cairo', 'EG');
    await room(fit._id, 'A', 2);
    await room(tooSmall._id, 'B', 1);
    await room(needsTwo._id, 'C', 2);
    await room(needsTwo._id, 'D', 3);

    await expect(service.search(query({ rooms: undefined })).then((result) => result.items.map((item) => item.name))).resolves.toEqual(['Fit', 'Needs Two']);
    await expect(service.search(query({ guests: 5, rooms: 2 })).then((result) => result.items.map((item) => item.name))).resolves.toEqual(['Needs Two']);
    await expect(service.search(query({ guests: 6, rooms: 2 })).then((result) => result.items.map((item) => item.name))).resolves.toEqual([]);
    await expect(service.search(query({ guests: 4, rooms: 1 })).then((result) => result.total)).resolves.toBe(0);
  });

  it('rejects a room that misses a night, is blocked, deactivated, or reserved', async () => {
    const open = await hotel('Open', 'cairo', 'EG');
    const partial = await hotel('Partial', 'cairo', 'EG');
    const blocked = await hotel('Blocked', 'cairo', 'EG');
    const closedRoom = await hotel('Closed Room', 'cairo', 'EG');
    const reserved = await hotel('Reserved', 'cairo', 'EG');
    const held = await hotel('Held', 'cairo', 'EG');
    await room(open._id, 'A', 2, [{ startDate: '2026-12-01', endDate: '2026-12-03' }, { startDate: '2026-12-03', endDate: '2026-12-04' }]);
    await room(partial._id, 'B', 2, [{ startDate: '2026-12-01', endDate: '2026-12-02' }]);
    await room(blocked._id, 'C', 2, [stay], { blockedPeriods: [{ startDate: '2026-12-02', endDate: '2026-12-03' }] });
    await room(closedRoom._id, 'D', 2, [stay], { status: ProviderStatus.Deactivated });
    const confirmed = await room(reserved._id, 'E', 2);
    const pending = await room(held._id, 'F', 2);
    reservationGuard.activeOverlapStatus.mockImplementation(async (roomId: string) => {
      if (roomId === confirmed.id) return 'Confirmed';
      if (roomId === pending.id) return 'Pending Payment';
      return undefined;
    });

    const result = await service.search(query());

    expect(result.items.map((item) => item.name)).toEqual(['Open']);
    expect(result.items[0].availableRoomCount).toBe(1);
  });

  it('searches by country and returns an empty page when nothing matches', async () => {
    const cairo = await hotel('Nile', 'cairo', 'EG');
    const coast = await hotel('Coast', 'alexandria', 'EG');
    await hotel('Marina', 'dubai', 'AE');
    await room(cairo._id, 'A', 2);
    await room(coast._id, 'B', 2);

    const result = await service.search(query({ cityId: undefined, countryCode: 'eg' }));

    expect(result.items.map((item) => item.name)).toEqual(['Coast', 'Nile']);
    expect(result.criteria.country).toEqual({ code: 'EG', name: 'Egypt' });
    expect(result.criteria.city).toBeUndefined();
    await expect(service.search(query({ guests: 9 })).then((empty) => empty)).resolves.toMatchObject({ items: [], total: 0, totalPages: 0 });
  });

  it('paginates after availability filtering', async () => {
    const first = await hotel('Alpha', 'cairo', 'EG');
    const second = await hotel('Zed', 'cairo', 'EG');
    await room(first._id, 'A', 2);
    await room(second._id, 'B', 2);

    const page = await service.search(query({ limit: 1 }));

    expect(page).toMatchObject({ total: 2, page: 1, limit: 1, totalPages: 2 });
    expect(page.items.map((item) => item.name)).toEqual(['Alpha']);
  });

  it('rejects invalid dates, past check-in, and unknown or mismatched locations', async () => {
    await expect(rejected(query({ checkIn: '2026-11-19' }))).resolves.toEqual([
      { field: 'checkIn', messages: ['checkIn cannot be before today'] },
    ]);
    await expect(rejected(query({ checkIn: '2026-11-20', checkOut: '2026-11-20' }))).resolves.toEqual([
      { field: 'checkOut', messages: ['checkOut must be after checkIn'] },
    ]);
    await expect(rejected(query({ checkOut: '2026-12-01' }))).resolves.toEqual([
      { field: 'checkOut', messages: ['checkOut must be after checkIn'] },
    ]);
    await expect(rejected(query({ checkIn: '2026-02-31' }))).resolves.toEqual([
      { field: 'checkIn', messages: ['checkIn must be a real calendar date'] },
    ]);
    await expect(rejected(query({ cityId: 'Cairo' }))).resolves.toEqual([
      { field: 'cityId', messages: ['cityId must reference a canonical seeded city_id'] },
    ]);
    await expect(rejected(query({ cityId: undefined, countryCode: undefined }))).resolves.toEqual([
      { field: 'cityId', messages: ['Provide a cityId or a countryCode'] },
    ]);
    await expect(rejected(query({ countryCode: 'AE' }))).resolves.toEqual([
      { field: 'countryCode', messages: ['countryCode does not match the seeded country of cityId'] },
    ]);
  });

  async function rejected(input: SearchHotelsQueryDto) {
    try {
      await service.search(input);
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      return ((error as BadRequestException).getResponse() as { errors: unknown }).errors;
    }
    throw new Error('expected a bad request');
  }
});
