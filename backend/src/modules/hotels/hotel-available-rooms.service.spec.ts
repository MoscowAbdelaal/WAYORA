import { BadRequestException, NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import { AvailableHotelRoomsQueryDto } from './dto/available-hotel-rooms-query.dto';
import { HotelAvailableRoomsService } from './hotel-available-rooms.service';
import { HotelRoomsService } from './hotel-rooms.service';
import { Hotel, HotelSchema } from './schemas/hotel.schema';
import { HotelRoom, HotelRoomSchema } from './schemas/hotel-room.schema';

jest.setTimeout(120_000);

describe('HotelAvailableRoomsService (HTL-15)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let hotels: Model<Hotel>;
  let roomModel: Model<HotelRoom>;
  let service: HotelAvailableRoomsService;
  let roomService: HotelRoomsService;
  let reservationGuard: { activeOverlapStatus: jest.Mock };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-available-rooms-test' }).asPromise();
    hotels = connection.model(Hotel.name, HotelSchema) as Model<Hotel>;
    roomModel = connection.model(HotelRoom.name, HotelRoomSchema) as Model<HotelRoom>;
    connection.model(City.name, CitySchema);
    connection.model(Country.name, CountrySchema);
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    const cities = connection.model(City.name) as Model<City>;
    const countries = connection.model(Country.name) as Model<Country>;
    await countries.create({ code: 'EG', name: 'Egypt', currency: 'EGP' });
    await cities.create({ city_id: 'cairo', name: 'Cairo', country_code: 'EG' });
    reservationGuard = { activeOverlapStatus: jest.fn().mockResolvedValue(undefined) };
    roomService = new HotelRoomsService(
      new ResourceAccessPolicy(),
      { getCurrency: async () => 'EGP' } as PlatformCurrencyService,
      roomModel,
      hotels,
      undefined,
      undefined,
      reservationGuard as never,
    );
    service = new HotelAvailableRoomsService(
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

  const stay = [{ startDate: '2026-12-01', endDate: '2026-12-04' }];

  async function hotel(status = ProviderStatus.Active) {
    return hotels.create({
      name: 'Nile View', address: '1 Street', cityId: 'cairo', countryCode: 'EG', description: 'Hotel',
      photos: [], starClassification: 4, amenities: ['Wi-Fi'], status,
    });
  }

  async function room(
    hotelId: Types.ObjectId,
    name: string,
    maxOccupancy: number,
    pricePerNight: number,
    periods = stay,
    extra: { status?: ProviderStatus; blockedPeriods?: Array<{ startDate: string; endDate: string }> } = {},
  ) {
    return roomModel.create({
      hotelId, name, type: 'Double', beds: name === '202' ? 2 : 1, maxOccupancy, pricePerNight, currency: 'EGP',
      availabilityPeriods: periods, blockedPeriods: extra.blockedPeriods ?? [], status: extra.status ?? ProviderStatus.Active,
    });
  }

  function query(overrides: Partial<AvailableHotelRoomsQueryDto> = {}): AvailableHotelRoomsQueryDto {
    return { checkIn: '2026-12-01', checkOut: '2026-12-04', ...overrides };
  }

  it('prices each free room for every night and excludes rooms that cannot be reserved', async () => {
    const record = await hotel();
    const open = await room(record._id, '201', 2, 10000);
    await room(record._id, '202', 3, 15000, [{ startDate: '2026-12-01', endDate: '2026-12-03' }, { startDate: '2026-12-03', endDate: '2026-12-04' }]);
    await room(record._id, 'short', 2, 9000, [{ startDate: '2026-12-01', endDate: '2026-12-02' }]);
    await room(record._id, 'blocked', 2, 9000, stay, { blockedPeriods: [{ startDate: '2026-12-02', endDate: '2026-12-03' }] });
    await room(record._id, 'closed', 4, 9000, stay, { status: ProviderStatus.Deactivated });
    const reserved = await room(record._id, 'reserved', 4, 9000);
    const held = await room(record._id, 'held', 4, 9000);
    reservationGuard.activeOverlapStatus.mockImplementation(async (roomId: string) => {
      if (roomId === reserved.id) return 'Confirmed';
      if (roomId === held.id) return 'Pending Payment';
      return undefined;
    });

    const result = await service.forStay(record.id, query());

    expect(result.nights).toBe(3);
    expect(result.city).toEqual({ city_id: 'cairo', name: 'Cairo' });
    expect(result.rooms.map((item) => item.name)).toEqual(['201', '202']);
    expect(result.rooms[0]).toEqual({
      id: open.id, name: '201', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 10000, currency: 'EGP', totalStayPrice: 30000,
    });
    expect(result.rooms[1].totalStayPrice).toBe(45000);
    expect(result.rooms[0]).not.toHaveProperty('city');
  });

  it('prices a one-night stay from the current nightly price', async () => {
    const record = await hotel();
    await room(record._id, '201', 2, 12500, [{ startDate: '2026-12-01', endDate: '2026-12-02' }]);
    const result = await service.forStay(record.id, query({ checkOut: '2026-12-02' }));
    expect(result).toMatchObject({ nights: 1, rooms: [{ pricePerNight: 12500, totalStayPrice: 12500 }] });
  });

  it('prices a selection of several qualifying rooms and rejects one that does not fit', async () => {
    const record = await hotel();
    const small = await room(record._id, '201', 2, 10000);
    const large = await room(record._id, '202', 3, 15000);
    const selected = await service.forStay(record.id, query({ roomIds: [large.id, small.id], guests: 5 }));
    expect(selected.rooms.map((item) => item.totalStayPrice)).toEqual([45000, 30000]);
    await expect(rejected(record.id, query({ roomIds: [small.id], guests: 3 }))).resolves.toEqual([
      { field: 'guests', messages: ['The selected rooms cannot accommodate the requested guests'] },
    ]);
    await expect(rejected(record.id, query({ roomIds: [small.id, new Types.ObjectId().toString()] }))).resolves.toEqual([
      { field: 'roomIds', messages: ['Every selected room must be available for the entire stay'] },
    ]);
  });

  it('returns no rooms for a deactivated hotel and an empty stay when nothing is free', async () => {
    const closed = await hotel(ProviderStatus.Deactivated);
    await room(closed._id, '201', 2, 10000);
    await expect(service.forStay(closed.id, query())).resolves.toMatchObject({ rooms: [], nights: 3 });
    const open = await hotel();
    await expect(service.forStay(open.id, query())).resolves.toMatchObject({ rooms: [] });
  });

  it('rejects invalid dates before reading rooms or calculating a price', async () => {
    const record = await hotel();
    await room(record._id, '201', 2, 10000);
    const lookup = jest.spyOn(roomService, 'freeRoomsForHotels');
    await expect(rejected(record.id, query({ checkIn: '2026-11-19' }))).resolves.toEqual([
      { field: 'checkIn', messages: ['checkIn cannot be before today'] },
    ]);
    await expect(rejected(record.id, query({ checkOut: '2026-12-01' }))).resolves.toEqual([
      { field: 'checkOut', messages: ['checkOut must be after checkIn'] },
    ]);
    await expect(rejected(record.id, query({ checkIn: '2026-02-31' }))).resolves.toEqual([
      { field: 'checkIn', messages: ['checkIn must be a real calendar date'] },
    ]);
    expect(lookup).not.toHaveBeenCalled();
    await expect(service.forStay(new Types.ObjectId().toString(), query())).rejects.toBeInstanceOf(NotFoundException);
  });

  async function rejected(hotelId: string, input: AvailableHotelRoomsQueryDto) {
    try {
      await service.forStay(hotelId, input);
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      return ((error as BadRequestException).getResponse() as { errors: unknown }).errors;
    }
    throw new Error('expected a bad request');
  }
});
