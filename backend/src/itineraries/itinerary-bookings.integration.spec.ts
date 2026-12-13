import { BadRequestException, INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { PlatformCurrencyService } from '../common/currency/platform-currency.service';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { City, CitySchema } from '../common/reference/city.schema';
import { AuthSessionService } from '../modules/auth/auth-session.service';
import { User, UserSchema, UserRole } from '../modules/auth/schemas/user.schema';
import { AuthorizationModule } from '../modules/authorization/authorization.module';
import { FlightBooking, FlightBookingSchema } from '../modules/flight-bookings/schemas/flight-booking.schema';
import { FlightBookingStatus } from '../modules/flight-bookings/flight-booking-status';
import { HotelReservation, HotelReservationSchema } from '../modules/hotel-bookings/schemas/hotel-reservation.schema';
import { HotelReservationStatus } from '../modules/hotel-bookings/hotel-reservation-status';
import { generateBookingReference } from '../modules/flight-bookings/booking-reference';
import { validationExceptionFactory } from '../common/validation/validation-error.util';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';
import { ItineraryBookingsService } from './itinerary-bookings.service';
import { ItineraryBookingsController } from './itinerary-bookings.controller';
import { ItinerariesService } from './itineraries.service';
import { ItinerariesController } from './itineraries.controller';
import { PublicItinerariesController } from './public-itineraries.controller';
import { BudgetEntriesService } from './budget-entries.service';
import { BudgetEntriesController } from './budget-entries.controller';
import { BudgetCalculatorService } from './budget-calculator.service';
import { BudgetConversionService } from './budget-conversion.service';
import { BudgetConversionController } from './budget-conversion.controller';
import { ExchangeRatesService } from './exchange-rates.service';

describe('ITN-27 booking links and integrated budgets', () => {
  let mongo: MongoMemoryServer, connection: Connection, app: INestApplication;
  let trips: Model<Itinerary>, flights: Model<FlightBooking>, hotels: Model<HotelReservation>, users: Model<User>;
  const owner = new Types.ObjectId(), other = new Types.ObjectId();
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create(); connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn27-isolated' }).asPromise();
    trips = connection.model<Itinerary>(Itinerary.name, ItinerarySchema) as unknown as Model<Itinerary>; flights = connection.model<FlightBooking>(FlightBooking.name, FlightBookingSchema) as unknown as Model<FlightBooking>;
    hotels = connection.model<HotelReservation>(HotelReservation.name, HotelReservationSchema) as unknown as Model<HotelReservation>; users = connection.model<User>(User.name, UserSchema) as unknown as Model<User>;
    const countries = connection.model<Country>(Country.name, CountrySchema) as unknown as Model<Country>;
    const cities = connection.model<City>(City.name, CitySchema) as unknown as Model<City>;
    await countries.create([{ code: 'US', name: 'United States', currency: 'USD' }, { code: 'FR', name: 'France', currency: 'EUR' }]);
    await cities.create([{ city_id: 'new_york', name: 'New York', country_code: 'US' }, { city_id: 'paris', name: 'Paris', country_code: 'FR' }]);
    const fixture = await Test.createTestingModule({ imports: [AuthorizationModule],
      controllers: [ItineraryBookingsController, ItinerariesController, PublicItinerariesController, BudgetEntriesController, BudgetConversionController],
      providers: [ItineraryBookingsService, ItinerariesService, BudgetEntriesService, BudgetCalculatorService, BudgetConversionService,
        { provide: getModelToken(Itinerary.name), useValue: trips }, { provide: getModelToken(FlightBooking.name), useValue: flights },
        { provide: getModelToken(HotelReservation.name), useValue: hotels }, { provide: getModelToken(User.name), useValue: users },
        { provide: getModelToken(Country.name), useValue: countries }, { provide: getModelToken(City.name), useValue: cities },
        { provide: PlatformCurrencyService, useValue: new PlatformCurrencyService(new ConfigService({ platformCurrency: 'USD' }), countries) },
        { provide: ExchangeRatesService, useValue: { supported: async () => new Set(['USD', 'EUR']), validate: (c: string) => { if (!['USD', 'EUR'].includes(c)) throw new BadRequestException(); },
          select: async () => ({ snapshot: { _id: '2030-12-01', rateDate: '2030-12-01', providerDate: '2030-12-01', provider: 'fixture', baseCurrency: 'USD', rates: { USD: '1', EUR: '2' } }, cached: true, stale: false, fallbackReason: null }) } },
        { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token: string) => {
          if (!['owner', 'other', 'forced'].includes(token) && !Object.values(UserRole).includes(token as UserRole)) throw new UnauthorizedException();
          return { id: (token === 'owner' ? owner : other).toString(), name: token, email: 'fixture@example.com',
            role: Object.values(UserRole).includes(token as UserRole) ? token : UserRole.RegisteredUser, mustChangePassword: token === 'forced' };
        } } },
      ] }).compile();
    app = fixture.createNestApplication(); app.setGlobalPrefix('api'); app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true,
      forbidNonWhitelisted: true, transformOptions: { enableImplicitConversion: true }, exceptionFactory: validationExceptionFactory })); await app.init();
  }, 60000);
  beforeEach(async () => {
    await Promise.all([trips.deleteMany({}), flights.deleteMany({}), hotels.deleteMany({}), users.deleteMany({})]);
    await users.create({ _id: owner, name: 'Owner', email: 'owner@example.com', passwordHash: 'fixture', termsAndPrivacyConsent: true, preferredCurrency: 'USD' });
    await users.create({ _id: other, name: 'Other', email: 'other@example.com', passwordHash: 'fixture', termsAndPrivacyConsent: true, preferredCurrency: 'USD' });
  });
  afterAll(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });
  const api = () => request(app.getHttpServer());
  function link(id: string, body: object, token = 'owner') { const req = api().post(`/api/itineraries/${id}/bookings`).send(body); return token ? req.set('Cookie', `access_token=${encodeURIComponent(token)}`) : req; }
  const get = (path: string, token = 'owner') => api().get('/api' + path).set('Cookie', `access_token=${encodeURIComponent(token)}`);
  async function trip(who = owner) {
    return trips.create({ ownerId: who, title: 'Link acceptance', countries: ['US', 'FR'], startDate: '2030-12-01',
      days: [{ cityId: 'new_york', budgetEntries: [{ category: 'Food', amount: '10.00', currency: 'USD' }],
        activities: [{ name: 'Custom activity', cost: '5.00', costCurrency: 'USD' }] }, { cityId: 'paris' }] });
  }
  async function booking(type: 'flight' | 'hotel', status = 'Confirmed', who = owner, amount = 12550) {
    if (type === 'flight') return flights.create({ userId: who, flightId: new Types.ObjectId(), cabinId: new Types.ObjectId(), seats: 1,
      passengers: [{ firstName: 'Fixture', lastName: 'Passenger', email: 'private@example.com', extraBags: 0 }], status: status as FlightBookingStatus,
      totalAmount: { value: amount, currency: 'USD' } });
    return hotels.create({ userId: who, hotelId: new Types.ObjectId(), bookingReference: generateBookingReference(), cityId: 'paris', cityName: 'Paris',
      countryCode: 'FR', countryName: 'France', checkIn: '2030-12-01', checkOut: '2030-12-03', nights: 2,
      rooms: [{ roomId: new Types.ObjectId(), name: 'Fixture', type: 'Double', beds: 1, maxOccupancy: 2, adults: 1, children: [], pricePerNight: 10000, totalStayPrice: amount, currency: 'USD' }],
      status: status as HotelReservationStatus, totalAmount: { value: amount, currency: 'USD' }, holdExpiresAt: new Date('2030-12-01') });
  }
  it.each(['flight', 'hotel'] as const)('links an owned %s booking without copying or changing its source record', async (type) => {
    const t = await trip(), b = await booking(type); const model = type === 'flight' ? flights : hotels;
    const before = await model.collection.findOne({ _id: b._id });
    const response = await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: type, bookingId: b.id }).expect(201);
    expect(response.body).toMatchObject({ dayId: t.days[0]._id.toString(), bookingType: type, bookingId: b.id });
    const stored = (await trips.findById(t._id).lean())!.days[0].bookingLinks[0];
    expect(Object.keys(stored).sort()).toEqual(['_id', 'bookingId', 'bookingType']);
    expect(await model.collection.findOne({ _id: b._id })).toEqual(before); expect(await model.countDocuments()).toBe(1);
    expect((await get(`/itineraries/${t.id}/bookings`).expect(200)).body.items).toHaveLength(1);
  });
  it('combines both booking types with existing activity/manual/transport sources exactly once, including groups and FX', async () => {
    const t = await trip(), f = await booking('flight'), h = await booking('hotel', 'Completed', owner, 20000);
    await trips.updateOne({ _id: t._id }, { $push: { transportCosts: { _id: new Types.ObjectId(), mode: 'Train', fromCityId: 'new_york', toCityId: 'paris', amount: Types.Decimal128.fromString('20.00'), currency: 'USD', dayId: t.days[0]._id } } });
    await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: f.id }).expect(201);
    await link(t.id, { dayId: t.days[1]._id.toString(), bookingType: 'hotel', bookingId: h.id }).expect(201);
    for (let i = 0; i < 2; i++) {
      const summary = (await get(`/itineraries/${t.id}/budget-summary`).expect(200)).body;
      expect(summary.byCurrency[0]).toMatchObject({ total: '360.50', intercityTransport: '145.50', categories: { Food: '10.00', Activities: '5.00', Accommodation: '200.00' } });
      expect(summary.days.map((d: { byCurrency: { total: string }[] }) => d.byCurrency[0].total)).toEqual(['160.50', '200.00']);
    }
    const detail = (await get(`/itineraries/${t.id}`).expect(200)).body;
    expect(detail.cityGroups.map((g: { budgetSubtotals: { total: string }[] }) => g.budgetSubtotals[0].total)).toEqual(['160.50', '200.00']);
    await users.updateOne({ _id: owner }, { $set: { preferredCurrency: 'EUR' } });
    expect((await get(`/itineraries/${t.id}/budget-summary/converted`).expect(200)).body.conversion.total).toBe('721.00');
  });
  it.each(['flight', 'hotel'] as const)('accepts Completed %s bookings and excludes later Cancelled/Pending/Expired states on read', async (type) => {
    const t = await trip(), b = await booking(type, 'Completed');
    await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: type, bookingId: b.id }).expect(201);
    for (const status of ['Cancelled', 'Pending Payment', 'Expired']) {
      await (type === 'flight' ? flights.collection : hotels.collection).updateOne({ _id: b._id }, { $set: { status } });
      expect((await get(`/itineraries/${t.id}/budget-summary`).expect(200)).body.byCurrency[0].total).toBe('15.00');
    }
  });
  it.each(['flight', 'hotel'].flatMap((type) => ['Pending Payment', 'Expired', 'Cancelled'].map((status) => ({ type: type as 'flight' | 'hotel', status }))))(
    'rejects ineligible booking %j', async ({ type, status }) => {
      const t = await trip(), b = await booking(type, status); await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: type, bookingId: b.id }).expect(409);
      expect((await get(`/itineraries/${t.id}/bookings`).expect(200)).body.items).toEqual([]);
    });
  it.each(['flight', 'hotel'] as const)('rejects another owner %s booking without disclosing it', async (type) => {
    const t = await trip(), b = await booking(type, 'Confirmed', other); await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: type, bookingId: b.id }).expect(404);
  });
  it.each(Object.values(UserRole))('rejects linking/listing/unlinking another user itinerary as %s', async (role) => {
    const t = await trip(), b = await booking('flight', 'Confirmed', other);
    await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id }, role).expect(404);
    await get(`/itineraries/${t.id}/bookings`, role).expect(404);
    await api().delete(`/api/itineraries/${t.id}/bookings/${new Types.ObjectId()}`).set('Cookie', `access_token=${encodeURIComponent(role)}`).expect(404);
  });
  it.each([{ bookingType: 'other' }, { dayId: 'bad' }, { bookingId: 'bad' }, { ownerId: 'injected' }, { amount: 123 }])('rejects invalid body %j', async (extra) => {
    const t = await trip(), b = await booking('flight'); await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id, ...extra }).expect(400);
  });
  it('rejects nonexistent, foreign-day and wrong-type references and handles legacy missing days', async () => {
    const t = await trip(), foreign = await trip(), b = await booking('flight');
    await link(t.id, { dayId: foreign.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id }).expect(404);
    await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: new Types.ObjectId().toString() }).expect(404);
    await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'hotel', bookingId: b.id }).expect(404);
    await link(new Types.ObjectId().toString(), { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id }).expect(404);
    await trips.collection.updateOne({ _id: t._id }, { $unset: { days: '' } });
    await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id }).expect(404);
  });
  it('atomically rejects concurrent and cross-day duplicate links, but allows the same booking in a separate owned itinerary', async () => {
    const t = await trip(), b = await booking('flight');
    const results = await Promise.all(t.days.map((day) => link(t.id, { dayId: day._id.toString(), bookingType: 'flight', bookingId: b.id })));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect((await get(`/itineraries/${t.id}/bookings`).expect(200)).body.items).toHaveLength(1);
    expect((await get(`/itineraries/${t.id}/budget-summary`).expect(200)).body.byCurrency[0].total).toBe('140.50');
    const otherTrip = await trip(); await link(otherTrip.id, { dayId: otherTrip.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id }).expect(201);
  });
  it('unlinking changes totals without cancelling the booking', async () => {
    const t = await trip(), b = await booking('hotel'); const l = (await link(t.id, { dayId: t.days[1]._id.toString(), bookingType: 'hotel', bookingId: b.id }).expect(201)).body;
    await api().delete(`/api/itineraries/${t.id}/bookings/${l._id}`).set('Cookie', 'access_token=owner').expect(200);
    expect((await hotels.findById(b._id))!.status).toBe('Confirmed'); expect((await get(`/itineraries/${t.id}/budget-summary`).expect(200)).body.byCurrency[0].total).toBe('15.00');
  });
  it('rejects a day deleted after source validation instead of inserting an orphan link', async () => {
    const t = await trip(), b = await booking('flight');
    let release!: () => void, reached!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; }), ready = new Promise<void>((resolve) => { reached = resolve; });
    const currency = app.get(PlatformCurrencyService), original = currency.assertConfigured.bind(currency);
    const spy = jest.spyOn(currency, 'assertConfigured').mockImplementationOnce(async (code) => { const value = await original(code); reached(); await gate; return value; });
    try {
      const pending = link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id }).then((response) => response);
      await ready; await trips.updateOne({ _id: t._id }, { $pull: { days: { _id: t.days[0]._id } } }); release();
      expect((await pending).status).toBe(409); expect((await get(`/itineraries/${t.id}/bookings`).expect(200)).body.items).toEqual([]);
    } finally { release(); spy.mockRestore(); }
  });
  it('reads authoritative booking totals on each budget request without accumulating cached expenses', async () => {
    const t = await trip(), b = await booking('flight'); await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id }).expect(201);
    await flights.updateOne({ _id: b._id }, { $set: { 'totalAmount.value': 12551 } });
    expect((await get(`/itineraries/${t.id}/budget-summary`).expect(200)).body.byCurrency[0].total).toBe('140.51');
    expect((await trips.findById(t._id))!.days[0].budgetEntries).toHaveLength(1);
  });
  it('preserves references and allocations through reorder/start-date changes, removes them with a day and leaves booking intact', async () => {
    const t = await trip(), b = await booking('flight'); await link(t.id, { dayId: t.days[1]._id.toString(), bookingType: 'flight', bookingId: b.id }).expect(201);
    await api().patch(`/api/itineraries/${t.id}/days/reorder`).set('Cookie', 'access_token=owner').send({ dayId: t.days[1]._id.toString(), position: 1 }).expect(200);
    await api().patch(`/api/itineraries/${t.id}`).set('Cookie', 'access_token=owner').send({ startDate: '2030-12-05' }).expect(200);
    const summary = (await get(`/itineraries/${t.id}/budget-summary`).expect(200)).body;
    expect(summary.days[0]).toMatchObject({ dayId: t.days[1]._id.toString(), date: '2030-12-05' }); expect(summary.days[0].byCurrency[0].total).toBe('125.50');
    await api().delete(`/api/itineraries/${t.id}/days/${t.days[1]._id}`).set('Cookie', 'access_token=owner').send({ confirm: true }).expect(200);
    expect((await get(`/itineraries/${t.id}/bookings`).expect(200)).body.items).toEqual([]); expect(await flights.findById(b._id)).not.toBeNull();
  });
  it('omits private booking references from Public views and clones while publishing only aggregate costs', async () => {
    const t = await trip(), b = await booking('flight'); await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id }).expect(201);
    await trips.updateOne({ _id: t._id }, { $set: { visibility: 'Public' } });
    const response = (await api().get(`/api/itineraries/public/${t.id}`).expect(200)).body;
    expect(response.ownerId).toBeUndefined(); expect(response.days[0].bookingLinks).toBeUndefined(); expect(JSON.stringify(response)).not.toContain(b.id);
    expect(JSON.stringify(response)).not.toContain('private@example.com'); expect(response.budget.byCurrency[0].total).toBe('140.50');
    const clone = (await api().post(`/api/itineraries/${t.id}/clone`).set('Cookie', 'access_token=other').expect(201)).body;
    expect(clone.days[0].bookingLinks).toEqual([]); expect((await get(`/itineraries/${clone._id}/budget-summary`, 'other').expect(200)).body.byCurrency[0].total).toBe('15.00');
  });
  it('fails closed on orphaned references and inconsistent booking currency or minor-unit amounts', async () => {
    const t = await trip(), b = await booking('flight'); await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id }).expect(201);
    await flights.collection.updateOne({ _id: b._id }, { $set: { 'totalAmount.currency': 'EUR' } }); await get(`/itineraries/${t.id}/budget-summary`).expect(503);
    await flights.collection.updateOne({ _id: b._id }, { $set: { 'totalAmount.currency': 'USD', 'totalAmount.value': 0.5 } }); await get(`/itineraries/${t.id}/budget-summary`).expect(503);
    await flights.deleteOne({ _id: b._id }); await get(`/itineraries/${t.id}/budget-summary`).expect(503);
  });
  it('requires authentication and preserves forced-password restrictions', async () => {
    const t = await trip(), b = await booking('flight'); for (const [token, status] of [['', 401], ['invalid', 401], ['forced', 403]] as const) await link(t.id, { dayId: t.days[0]._id.toString(), bookingType: 'flight', bookingId: b.id }, token).expect(status);
  });
  it('documents the real link schema and authentication', () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth('access_token', { type: 'apiKey', in: 'cookie' }, 'accessCookie').build());
    expect(doc.paths['/api/itineraries/{id}/bookings'].post!.security).toBeDefined(); expect(doc.components!.schemas!.CreateItineraryBookingLinkDto).toBeDefined();
  });
});
