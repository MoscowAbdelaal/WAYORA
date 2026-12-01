import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { City, CitySchema } from '../common/reference/city.schema';
import { PlatformCurrencyService } from '../common/currency/platform-currency.service';
import { ProviderStatus } from '../common/provider-status';
import { validationExceptionFactory } from '../common/validation/validation-error.util';
import { User, UserSchema, UserRole, AccountStatus } from '../modules/auth/schemas/user.schema';
import { AuthSessionService } from '../modules/auth/auth-session.service';
import { AuthorizationModule } from '../modules/authorization/authorization.module';
import { ResourceAccessPolicy } from '../modules/authorization/resource-access.policy';
import { HotelSearchService } from '../modules/hotels/hotel-search.service';
import { HotelSearchController } from '../modules/hotels/hotel-search.controller';
import { HotelRoomsService } from '../modules/hotels/hotel-rooms.service';
import { Hotel, HotelSchema } from '../modules/hotels/schemas/hotel.schema';
import { HotelRoom, HotelRoomSchema } from '../modules/hotels/schemas/hotel-room.schema';
import { HotelReservation, HotelReservationSchema } from '../modules/hotel-bookings/schemas/hotel-reservation.schema';
import { HotelReservationGuard } from '../modules/hotel-bookings/hotel-reservation.guard';
import { HotelReservationStatus } from '../modules/hotel-bookings/hotel-reservation-status';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';
import { ItinerariesService } from './itineraries.service';
import { ItineraryHotelSearchService } from './itinerary-hotel-search.service';
import { ItineraryHotelSearchController } from './itinerary-hotel-search.controller';

describe('ITN-25 HTTP and existing hotel availability integration', () => {
  let mongo: MongoMemoryServer, connection: Connection, app: INestApplication;
  let trips: Model<Itinerary>, users: Model<User>, cities: Model<City>, countries: Model<Country>, hotels: Model<Hotel>, rooms: Model<HotelRoom>, reservations: Model<HotelReservation>;
  const owner = new Types.ObjectId(), other = new Types.ObjectId(), now = new Date('2026-11-20T12:00:00Z');
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create(); connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn25-isolated' }).asPromise();
    trips = connection.model(Itinerary.name, ItinerarySchema); users = connection.model(User.name, UserSchema);
    cities = connection.model(City.name, CitySchema); countries = connection.model(Country.name, CountrySchema);
    hotels = connection.model(Hotel.name, HotelSchema); rooms = connection.model(HotelRoom.name, HotelRoomSchema); reservations = connection.model(HotelReservation.name, HotelReservationSchema);
    const roomService = new HotelRoomsService(new ResourceAccessPolicy(), { getCurrency: async () => 'EGP' } as PlatformCurrencyService,
      rooms, hotels, undefined, undefined, new HotelReservationGuard(reservations, () => now));
    const search = new HotelSearchService(roomService, () => now, hotels, cities, countries);
    const fixture = await Test.createTestingModule({ imports: [AuthorizationModule], controllers: [ItineraryHotelSearchController, HotelSearchController],
      providers: [ItinerariesService, ItineraryHotelSearchService,
        { provide: HotelSearchService, useValue: search }, { provide: getModelToken(Itinerary.name), useValue: trips },
        { provide: getModelToken(Country.name), useValue: countries }, { provide: getModelToken(City.name), useValue: cities },
        { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token: string) => {
          if (!['owner', 'other', 'forced'].includes(token) && !Object.values(UserRole).includes(token as UserRole)) throw new UnauthorizedException();
          return { id: (token === 'owner' ? owner : other).toString(), name: token, email: 'fixture@example.com',
            role: Object.values(UserRole).includes(token as UserRole) ? token : UserRole.RegisteredUser, mustChangePassword: token === 'forced' };
        } } },
      ] }).compile();
    app = fixture.createNestApplication(); app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true }, exceptionFactory: validationExceptionFactory })); await app.init();
  }, 60000);
  beforeEach(async () => {
    await Promise.all([trips.deleteMany({}), users.deleteMany({}), hotels.deleteMany({}), rooms.deleteMany({}), reservations.deleteMany({}), cities.deleteMany({}), countries.deleteMany({})]);
    await countries.create([{ code: 'EG', name: 'Egypt', currency: 'EGP' }, { code: 'FR', name: 'France', currency: 'EUR' }]);
    await cities.create([{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, { city_id: 'paris', name: 'Paris', country_code: 'FR' }]);
    await users.create({ _id: owner, name: 'Owner', email: 'owner@example.com', passwordHash: 'fixture', termsAndPrivacyConsent: true });
  });
  afterAll(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });
  async function trip(visibility: 'Private' | 'Public' = 'Private') {
    return trips.create({ ownerId: owner, title: 'Hotel test', countries: ['EG', 'FR'], startDate: '2026-12-31', visibility,
      days: ['cairo', 'cairo', 'paris', 'cairo'].map((cityId) => ({ cityId, notes: '' })), numberOfDays: 4, cityIds: ['cairo', 'paris'] });
  }
  function find(id: string, selector: string, query: Record<string, unknown> = {}, token = 'owner') {
    const req = request(app.getHttpServer()).get(`/api/itineraries/${id}/hotels`).query({ groupStartDayId: selector, guests: 2, ...query });
    return token ? req.set('Cookie', `access_token=${encodeURIComponent(token)}`) : req;
  }
  async function inventory(status = ProviderStatus.Active, cityId = 'cairo', countryCode = 'EG') {
    const h = await hotels.create({ name: 'Fixture Hotel', address: '1 Street', cityId, countryCode, description: 'Fixture', photos: [], starClassification: 4, amenities: [], status });
    const r = await rooms.create({ hotelId: h._id, name: 'Double', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 10000, currency: 'EGP',
      availabilityPeriods: [{ startDate: '2026-12-01', endDate: '2027-03-01' }], blockedPeriods: [], status: ProviderStatus.Active });
    return { h, r };
  }
  it('matches the existing public hotel-search response and leaves itinerary/inventory/prices unchanged', async () => {
    const t = await trip(); await inventory(); const before = await trips.findById(t._id).lean(), roomBefore = await rooms.findOne().lean();
    const result = await find(t.id, t.days[0]._id.toString()).expect('Cache-Control', 'no-store').expect(200);
    const direct = await request(app.getHttpServer()).get('/api/hotels/search').query({ cityId: 'cairo', countryCode: 'EG', checkIn: '2026-12-31', checkOut: '2027-01-02', guests: 2 }).expect(200);
    expect(result.body).toEqual(direct.body); expect(result.body.total).toBe(1);
    expect(result.body.criteria).toMatchObject({ checkIn: '2026-12-31', checkOut: '2027-01-02', guests: 2, rooms: 1 });
    expect(await trips.findById(t._id).lean()).toEqual(before); expect(await rooms.findOne().lean()).toEqual(roomBefore); expect(await reservations.countDocuments()).toBe(0);
  });
  it('supports room/guest counts, pagination and valid empty results', async () => {
    const t = await trip(); await inventory();
    for (const query of [{ guests: 3 }, { rooms: 2 }, { page: 2, limit: 1 }]) {
      const result = (await find(t.id, t.days[0]._id.toString(), query).expect(200)).body; expect(result.items).toEqual([]);
    }
    expect((await find(t.id, t.days[0]._id.toString(), { guests: 1, rooms: 1, limit: 1 }).expect(200)).body.total).toBe(1);
  });
  it('uses a later return visit separately and selects the canonical city rather than its display name', async () => {
    const t = await trip(); await inventory(ProviderStatus.Active, 'paris', 'FR');
    const second = (await find(t.id, t.days[2]._id.toString()).expect(200)).body;
    expect(second.criteria).toMatchObject({ city: { city_id: 'paris' }, checkIn: '2027-01-02', checkOut: '2027-01-03' }); expect(second.total).toBe(1);
    const third = (await find(t.id, t.days[3]._id.toString()).expect(200)).body;
    expect(third.criteria).toMatchObject({ city: { city_id: 'cairo' }, checkIn: '2027-01-03', checkOut: '2027-01-04' }); expect(third.total).toBe(0);
  });
  it.each([{ guests: 0 }, { guests: -1 }, { guests: 1.5 }, { guests: 'bad' }, { rooms: 0 }, { rooms: -1 }, { rooms: 1.5 },
    { rooms: 'bad' }, { page: 0 }, { limit: 51 }, { cityId: 'paris' }, { checkIn: '2027-02-01' }, { checkOut: '2027-02-03' }, { groupStartDayId: 'bad' }])(
    'rejects invalid counts, selectors or client date/location overrides %j', async (query) => {
      const t = await trip(); await find(t.id, t.days[0]._id.toString(), query).expect(400);
    });
  it('requires guests and groupStartDayId', async () => {
    const t = await trip(); await request(app.getHttpServer()).get(`/api/itineraries/${t.id}/hotels`).set('Cookie', 'access_token=owner').query({ guests: 2 }).expect(400);
    await request(app.getHttpServer()).get(`/api/itineraries/${t.id}/hotels`).set('Cookie', 'access_token=owner').query({ groupStartDayId: t.days[0]._id.toString() }).expect(400);
  });
  it('rejects middle-day, foreign-day, empty-itinerary and obsolete merged-group selectors', async () => {
    const t = await trip(), another = await trip();
    for (const selector of [t.days[1]._id.toString(), another.days[0]._id.toString()]) await find(t.id, selector).expect(404);
    await trips.updateOne({ _id: t._id }, { $set: { 'days.2.cityId': 'cairo' } }); await find(t.id, t.days[3]._id.toString()).expect(404);
    await trips.updateOne({ _id: t._id }, { $set: { days: [] } }); await find(t.id, t.days[0]._id.toString()).expect(404);
  });
  it.each(Object.values(UserRole))('denies another user Private groups without a %s bypass', async (role) => {
    const t = await trip(); await find(t.id, t.days[0]._id.toString(), {}, role).expect(404);
  });
  it('allows authenticated access to available Public groups, but not deactivated-author sources', async () => {
    const t = await trip('Public'); await find(t.id, t.days[0]._id.toString(), {}, 'other').expect(200);
    await users.updateOne({ _id: owner }, { $set: { status: AccountStatus.Deactivated } }); await find(t.id, t.days[0]._id.toString(), {}, 'other').expect(404);
  });
  it('requires authentication and preserves forced-password restrictions', async () => {
    const t = await trip(); for (const [token, status] of [['', 401], ['invalid', 401], ['forced', 403]] as const) await find(t.id, t.days[0]._id.toString(), {}, token).expect(status);
  });
  it('rejects missing itineraries and past derived check-ins through existing hotel rules', async () => {
    const t = await trip(); await find(new Types.ObjectId().toString(), t.days[0]._id.toString()).expect(404);
    await trips.updateOne({ _id: t._id }, { $set: { startDate: new Date('2026-11-19') } }); await find(t.id, t.days[0]._id.toString()).expect(400);
  });
  it('handles missing canonical cities and invalid city-country relationships explicitly', async () => {
    const t = await trip(); await cities.updateOne({ city_id: 'cairo' }, { $set: { country_code: 'XX' } }); await find(t.id, t.days[0]._id.toString()).expect(400);
    await cities.deleteOne({ city_id: 'cairo' }); await find(t.id, t.days[0]._id.toString()).expect(503);
  });
  it('reuses Active hotel/room, full-stay coverage and blocked-night rules', async () => {
    const t = await trip(); const { h, r } = await inventory();
    await hotels.updateOne({ _id: h._id }, { $set: { status: ProviderStatus.Deactivated } }); expect((await find(t.id, t.days[0]._id.toString()).expect(200)).body.total).toBe(0);
    await hotels.updateOne({ _id: h._id }, { $set: { status: ProviderStatus.Active } });
    for (const change of [{ status: ProviderStatus.Deactivated }, { status: ProviderStatus.Active, availabilityPeriods: [{ startDate: '2026-12-31', endDate: '2027-01-01' }] },
      { availabilityPeriods: [{ startDate: '2026-12-01', endDate: '2027-03-01' }], blockedPeriods: [{ startDate: '2027-01-01', endDate: '2027-01-02' }] }]) {
      await rooms.updateOne({ _id: r._id }, { $set: change }); expect((await find(t.id, t.days[0]._id.toString()).expect(200)).body.total).toBe(0);
    }
    await rooms.updateOne({ _id: r._id }, { $set: { blockedPeriods: [{ startDate: '2027-01-02', endDate: '2027-01-03' }] } });
    expect((await find(t.id, t.days[0]._id.toString()).expect(200)).body.total).toBe(1);
  });
  it('reuses the real reservation guard for confirmed stays, active holds and expired holds', async () => {
    const t = await trip(), { r } = await inventory();
    const id = new Types.ObjectId();
    await reservations.collection.insertOne({ _id: id, rooms: [{ roomId: r._id }], checkIn: '2026-12-31', checkOut: '2027-01-02', status: HotelReservationStatus.Confirmed });
    expect((await find(t.id, t.days[0]._id.toString()).expect(200)).body.total).toBe(0);
    await reservations.collection.updateOne({ _id: id }, { $set: { status: HotelReservationStatus.PendingPayment, holdExpiresAt: new Date('2026-11-20T13:00:00Z') } });
    expect((await find(t.id, t.days[0]._id.toString()).expect(200)).body.total).toBe(0);
    await reservations.collection.updateOne({ _id: id }, { $set: { holdExpiresAt: new Date('2026-11-20T11:00:00Z') } });
    expect((await find(t.id, t.days[0]._id.toString()).expect(200)).body.total).toBe(1);
  });
  it('documents required group/guest selection and integer pagination without client dates', () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth('access_token', { type: 'apiKey', in: 'cookie' }, 'accessCookie').build());
    const op = doc.paths['/api/itineraries/{id}/hotels'].get!;
    const params = op.parameters as { name: string; required: boolean; schema: { type: string } }[];
    expect(params.find((p) => p.name === 'groupStartDayId')!.required).toBe(true);
    for (const name of ['guests', 'rooms', 'page', 'limit']) expect(params.find((p) => p.name === name)!.schema.type).toBe('integer');
    expect(params.some((p) => ['cityId', 'checkIn', 'checkOut'].includes(p.name))).toBe(false); expect(op.security).toBeDefined();
  });
});
