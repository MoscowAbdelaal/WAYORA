import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import request from 'supertest';
import { Airport, AirportSchema } from '../common/reference/airport.schema';
import { City, CitySchema } from '../common/reference/city.schema';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { ProviderStatus } from '../common/provider-status';
import { PlatformCurrencyService } from '../common/currency/platform-currency.service';
import { validationExceptionFactory } from '../common/validation/validation-error.util';
import { User, UserSchema, UserRole, AccountStatus } from '../modules/auth/schemas/user.schema';
import { AuthSessionService } from '../modules/auth/auth-session.service';
import { AuthorizationModule } from '../modules/authorization/authorization.module';
import { Airline, AirlineSchema } from '../modules/airlines/schemas/airline.schema';
import { Flight, FlightSchema } from '../modules/flights/schemas/flight.schema';
import { FlightSearchService } from '../modules/flights/flight-search.service';
import { FlightSearchController } from '../modules/flights/flight-search.controller';
import { AirportReferenceService } from '../modules/flights/airport-reference.service';
import { FlightStatus } from '../modules/flights/flight-status';
import { CabinType } from '../modules/flights/cabin-type';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';
import { ItinerariesService } from './itineraries.service';
import { ItineraryFlightSearchService } from './itinerary-flight-search.service';
import { ItineraryFlightSearchController } from './itinerary-flight-search.controller';

describe('ITN-26 HTTP, canonical airport mapping and shared flight search', () => {
  let mongo: MongoMemoryServer, connection: Connection, app: INestApplication;
  let trips: Model<Itinerary>, users: Model<User>, cities: Model<City>, countries: Model<Country>, airports: Model<Airport>, flights: Model<Flight>, airlines: Model<Airline>;
  const owner = new Types.ObjectId(), other = new Types.ObjectId(), now = new Date('2030-12-01T10:00:00Z');
  let airlineId: Types.ObjectId, counter = 0;
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create(); connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn26-isolated' }).asPromise();
    trips = connection.model(Itinerary.name, ItinerarySchema); users = connection.model(User.name, UserSchema);
    cities = connection.model(City.name, CitySchema); countries = connection.model(Country.name, CountrySchema); airports = connection.model(Airport.name, AirportSchema);
    flights = connection.model(Flight.name, FlightSchema); airlines = connection.model(Airline.name, AirlineSchema);
    const references = new AirportReferenceService(airports, cities, countries);
    const search = new FlightSearchService(references, { getCurrency: async () => 'EGP' } as PlatformCurrencyService, flights, { now: () => now });
    const fixture = await Test.createTestingModule({ imports: [AuthorizationModule], controllers: [ItineraryFlightSearchController, FlightSearchController],
      providers: [ItinerariesService, ItineraryFlightSearchService,
        { provide: getModelToken(Itinerary.name), useValue: trips }, { provide: getModelToken(City.name), useValue: cities },
        { provide: getModelToken(Country.name), useValue: countries }, { provide: getModelToken(Airport.name), useValue: airports },
        { provide: FlightSearchService, useValue: search }, { provide: AirportReferenceService, useValue: references },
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
    await Promise.all([trips.deleteMany({}), users.deleteMany({}), cities.deleteMany({}), countries.deleteMany({}), airports.deleteMany({}), flights.deleteMany({}), airlines.deleteMany({})]);
    await countries.create([{ code: 'EG', name: 'Egypt', currency: 'EGP' }, { code: 'GB', name: 'United Kingdom', currency: 'GBP' }, { code: 'FR', name: 'France', currency: 'EUR' }]);
    await cities.create([{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, { city_id: 'london', name: 'London', country_code: 'GB' },
      { city_id: 'decoy', name: 'Cairo', country_code: 'FR' }, { city_id: 'no_airport', name: 'No Airport City', country_code: 'EG' }]);
    await airports.create([
      { iata_code: 'CAI', name: 'Cairo International', city_id: 'cairo', country_code: 'EG', time_zone: 'Africa/Cairo' },
      { iata_code: 'SPX', name: 'Sphinx International', city_id: 'cairo', country_code: 'EG', time_zone: 'Africa/Cairo' },
      { iata_code: 'LHR', name: 'Heathrow', city_id: 'london', country_code: 'GB', time_zone: 'Europe/London' },
      { iata_code: 'CDG', name: 'Cairo name decoy', city_id: 'decoy', country_code: 'FR', time_zone: 'Europe/Paris' },
    ]);
    await users.create({ _id: owner, name: 'Owner', email: 'owner@example.com', passwordHash: 'fixture', termsAndPrivacyConsent: true });
    airlineId = (await airlines.create({ name: 'Fixture Air', code: 'MS', status: ProviderStatus.Active, logo: { assetId: 'fixture', url: 'http://fixture/logo' } }))._id;
  });
  afterAll(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });
  async function trip(visibility: 'Private' | 'Public' = 'Private') {
    return trips.create({ ownerId: owner, title: 'Flight acceptance', countries: ['EG'], startDate: '2030-12-05', visibility,
      days: ['cairo', 'cairo', 'cairo'].map((cityId) => ({ cityId, notes: '' })), numberOfDays: 3, cityIds: ['cairo'] });
  }
  function find(id: string, query: Record<string, unknown> = {}, token = 'owner') {
    const req = request(app.getHttpServer()).get(`/api/itineraries/${id}/flights`).query({ departureAirport: 'LHR', passengers: 2, ...query });
    return token ? req.set('Cookie', `access_token=${encodeURIComponent(token)}`) : req;
  }
  async function flight(from = 'LHR', to = 'CAI', departure = '2030-12-05T10:00:00Z', status = FlightStatus.Scheduled) {
    const time = new Date(departure);
    return flights.create({ airlineId, flightNumber: `MS${++counter}`, departureAirport: from, arrivalAirport: to, departureTime: time,
      arrivalTime: new Date(time.getTime() + 5 * 3600000), departureLocalDate: departure.slice(0, 10), status,
      cabins: [{ type: CabinType.Economy, totalSeats: 10, bookedSeats: 0, heldSeats: 0, price: 50000, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }] });
  }
  it('searches all exact canonical-city airports and equals direct flight search without modifying prices or originals', async () => {
    const t = await trip(); await flight(); await flight('LHR', 'SPX'); await flight('LHR', 'CDG');
    const before = await trips.findById(t._id).lean(), inventory = await flights.find().sort({ _id: 1 }).lean();
    const result = (await find(t.id).expect('Cache-Control', 'no-store').expect(200)).body;
    expect(result).toMatchObject({ status: 'searched', departureDate: '2030-12-05', returnDate: null, destinationAirports: ['CAI', 'SPX'] });
    expect(result.results).toHaveLength(2);
    for (const route of result.results) {
      const direct = await request(app.getHttpServer()).get('/api/flights/search').query({ departureAirport: 'LHR', arrivalAirport: route.arrivalAirport, departureDate: '2030-12-05', passengers: 2 }).expect(200);
      expect(route.search).toEqual(direct.body); expect(route.search.items).toHaveLength(1);
      expect(route.search.items[0].cabins[0]).toMatchObject({ price: 50000, currency: 'EGP', availableSeats: 10 });
    }
    expect(await trips.findById(t._id).lean()).toEqual(before); expect(await flights.find().sort({ _id: 1 }).lean()).toEqual(inventory);
  });
  it('reuses round-trip pairing per destination and defaults return to the final day', async () => {
    const t = await trip(); await flight(); await flight('CAI', 'LHR', '2030-12-07T10:00:00Z'); await flight('LHR', 'SPX');
    const result = (await find(t.id, { tripType: 'round-trip' }).expect(200)).body;
    expect(result.returnDate).toBe('2030-12-07');
    expect(result.results[0].search.outbound.total).toBe(1); expect(result.results[0].search.return.total).toBe(1);
    expect(result.results[1].search.outbound.items).toEqual([]); expect(result.results[1].search.return.items).toEqual([]);
    const direct = await request(app.getHttpServer()).get('/api/flights/search').query({ tripType: 'round-trip', departureAirport: 'LHR', arrivalAirport: 'CAI', departureDate: '2030-12-05', returnDate: '2030-12-07', passengers: 2 }).expect(200);
    expect(result.results[0].search).toEqual(direct.body);
  });
  it('supports explicit dates, pagination, price filters and sorting through the shared service', async () => {
    const t = await trip(); await flight();
    const overridden = (await find(t.id, { departureDate: '2030-12-08', tripType: 'round-trip', returnDate: '2030-12-10', returnPage: 2, returnLimit: 1 }).expect(200)).body;
    expect(overridden).toMatchObject({ departureDate: '2030-12-08', returnDate: '2030-12-10' });
    const filtered = (await find(t.id, { minPrice: 50001, maxPrice: 60000, sort: 'price', order: 'desc', page: 1, limit: 1 }).expect(200)).body;
    expect(filtered.results[0].search.items).toEqual([]); expect(filtered.results[0].search.filters).toMatchObject({ minPrice: 50001, maxPrice: 60000, sort: 'price', order: 'desc' });
  });
  it('uses a one-day itinerary date as both default round-trip dates', async () => {
    const t = await trip(); await trips.updateOne({ _id: t._id }, { $set: { days: [t.days[0]] } });
    expect((await find(t.id, { tripType: 'round-trip' }).expect(200)).body.returnDate).toBe('2030-12-05');
  });
  it('returns unsupported for cities with no airport and does not match identical display names', async () => {
    const t = await trip(); await airports.deleteMany({ city_id: 'cairo' });
    expect((await find(t.id).expect(200)).body).toMatchObject({ status: 'unsupported-destination', reason: 'no-airports-for-city', results: [], destinationAirports: [] });
    await find(t.id, { departureAirport: 'ZZZ' }).expect(400);
  });
  it('excludes same-origin routes and explicitly reports a sole identical airport', async () => {
    const t = await trip(); let result = (await find(t.id, { departureAirport: 'CAI' }).expect(200)).body;
    expect(result.destinationAirports).toEqual(['CAI', 'SPX']); expect(result.results.map((r: { arrivalAirport: string }) => r.arrivalAirport)).toEqual(['SPX']);
    await airports.deleteOne({ iata_code: 'SPX' }); result = (await find(t.id, { departureAirport: 'CAI' }).expect(200)).body;
    expect(result).toMatchObject({ status: 'unsupported-destination', reason: 'no-distinct-destination-airport', results: [] });
  });
  it.each(['returnDate', 'returnPage', 'returnLimit'].flatMap((field) => [
    { field, soleOrigin: false }, { field, soleOrigin: true },
  ]))('returns 400 for one-way return fields even without an eligible destination: %j', async ({ field, soleOrigin }) => {
    const t = await trip();
    if (soleOrigin) await airports.deleteOne({ iata_code: 'SPX' });
    else await airports.deleteMany({ city_id: 'cairo' });
    const response = await find(t.id, { departureAirport: soleOrigin ? 'CAI' : 'LHR', [field]: field === 'returnDate' ? '2030-12-07' : 1 }).expect(400);
    expect(response.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
  });
  it.each([{ departureAirport: 'ZZZ' }, { departureAirport: 'London' }, { passengers: 0 }, { passengers: -1 }, { passengers: 1.5 },
    { passengers: 'bad' }, { tripType: 'invalid' }, { departureDate: 'bad' }, { departureDate: '2030-02-30' }, { departureDate: '2020-01-01' },
    { tripType: 'round-trip', returnDate: '2030-12-04' }, { returnDate: '2030-12-07' }, { returnPage: 2 },
    { minPrice: 500, maxPrice: 100 }, { order: 'desc' }, { page: 0 }, { limit: 51 }, { arrivalAirport: 'CDG' }, { cityId: 'decoy' }])(
    'rejects invalid shared criteria or destination overrides %j', async (query) => { const t = await trip(); await find(t.id, query).expect(400); });
  it('requires origin and passengers and rejects an empty or nonexistent itinerary', async () => {
    const t = await trip();
    for (const query of [{ departureAirport: 'LHR' }, { passengers: 2 }]) await request(app.getHttpServer()).get(`/api/itineraries/${t.id}/flights`).set('Cookie', 'access_token=owner').query(query).expect(400);
    await trips.updateOne({ _id: t._id }, { $set: { days: [] } }); await find(t.id).expect(400);
    await find(new Types.ObjectId().toString()).expect(404); await find('not-an-id').expect(404);
  });
  it.each(Object.values(UserRole))('denies cross-owner Private access for %s', async (role) => {
    const t = await trip(); await find(t.id, {}, role).expect(404);
  });
  it('allows authenticated Public readers but rejects privacy revocation and unavailable authors', async () => {
    const t = await trip('Public'); await find(t.id, {}, 'other').expect(200);
    await trips.updateOne({ _id: t._id }, { $set: { visibility: 'Private' } }); await find(t.id, {}, 'other').expect(404);
    await trips.updateOne({ _id: t._id }, { $set: { visibility: 'Public' } }); await users.updateOne({ _id: owner }, { $set: { status: AccountStatus.Deactivated } });
    await find(t.id, {}, 'other').expect(404);
  });
  it('requires authentication and keeps forced-password restrictions', async () => {
    const t = await trip(); for (const [token, status] of [['', 401], ['invalid', 401], ['forced', 403]] as const) await find(t.id, {}, token).expect(status);
  });
  it('reuses status, airline availability and seat-capacity rules', async () => {
    const t = await trip(), f = await flight();
    for (const change of [{ status: FlightStatus.Cancelled }, { status: FlightStatus.Scheduled, 'cabins.0.bookedSeats': 10 },
      { 'cabins.0.bookedSeats': 0, 'cabins.0.heldSeats': 10 }]) {
      await flights.updateOne({ _id: f._id }, { $set: change }); expect((await find(t.id).expect(200)).body.results[0].search.total).toBe(0);
    }
    await flights.updateOne({ _id: f._id }, { $set: { 'cabins.0.heldSeats': 0 } }); await airlines.updateOne({ _id: airlineId }, { $set: { status: ProviderStatus.Deactivated } });
    expect((await find(t.id).expect(200)).body.results[0].search.total).toBe(0);
  });
  it('fails explicitly on unresolved cities, invalid time zones and inconsistent airport-country links', async () => {
    const t = await trip(); await airports.updateOne({ iata_code: 'CAI' }, { $set: { time_zone: 'bad-zone' } }); await find(t.id).expect(503);
    await airports.updateOne({ iata_code: 'CAI' }, { $set: { time_zone: 'Africa/Cairo', country_code: 'FR' } }); await find(t.id).expect(503);
    await cities.deleteOne({ city_id: 'cairo' }); await find(t.id).expect(503);
  });
  it('documents optional departure date, integer passenger fields and airport-specific union responses', () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth('access_token', { type: 'apiKey', in: 'cookie' }, 'accessCookie').build());
    const op = doc.paths['/api/itineraries/{id}/flights'].get!;
    const params = op.parameters as { name: string; required: boolean; schema: { type: string } }[];
    expect(params.find((p) => p.name === 'departureDate')!.required).toBe(false);
    expect(params.find((p) => p.name === 'passengers')!.schema.type).toBe('integer');
    expect(params.some((p) => p.name === 'arrivalAirport')).toBe(false); expect(op.security).toBeDefined(); expect(doc.components!.schemas!.ItineraryFlightSearchResponseDto).toBeDefined();
  });
});
