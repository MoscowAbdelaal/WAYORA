import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { PlatformCurrencyService } from '../src/common/currency/platform-currency.service';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { ProviderStatus } from '../src/common/provider-status';
import { Airport, AirportSchema } from '../src/common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../src/common/reference/attraction.schema';
import { City, CitySchema } from '../src/common/reference/city.schema';
import { Country, CountrySchema } from '../src/common/reference/country.schema';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';
import { loadReferenceDatasets, seedReferenceData } from '../src/database/seeds/reference-data.seeder';
import { Airline, AirlineSchema } from '../src/modules/airlines/schemas/airline.schema';
import { User, UserRole, UserSchema } from '../src/modules/auth/schemas/user.schema';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { CabinType } from '../src/modules/flights/cabin-type';
import { FlightSearchController } from '../src/modules/flights/flight-search.controller';
import { FlightSearchService } from '../src/modules/flights/flight-search.service';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { Flight, FlightSchema } from '../src/modules/flights/schemas/flight.schema';

jest.setTimeout(120_000);

describe('GET /api/flights/search (e2e, FLT-11)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  // Mixed model types; each use site casts to its concrete Model<T>.
  let models: Record<string, any>;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let users: Model<User>;
  let app: INestApplication<App>;

  const criteria = { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: '2' };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-flight-search-e2e' }).asPromise();
    models = {
      [Airport.name]: connection.model(Airport.name, AirportSchema),
      [City.name]: connection.model(City.name, CitySchema),
      [Country.name]: connection.model(Country.name, CountrySchema),
      [Attraction.name]: connection.model(Attraction.name, AttractionSchema),
      [Flight.name]: connection.model(Flight.name, FlightSchema),
      [Airline.name]: connection.model(Airline.name, AirlineSchema),
      [User.name]: connection.model(User.name, UserSchema),
    };
    flights = models[Flight.name] as Model<Flight>;
    airlines = models[Airline.name] as Model<Airline>;
    users = models[User.name] as Model<User>;
    await seedReferenceData(
      {
        airports: models[Airport.name],
        cities: models[City.name],
        countries: models[Country.name],
        attractions: models[Attraction.name],
      },
      await loadReferenceDatasets(),
    );

    const fixture = await Test.createTestingModule({
      controllers: [FlightSearchController],
      providers: [
        FlightSearchService,
        AirportReferenceService,
        { provide: PlatformCurrencyService, useValue: { getCurrency: async () => 'EGP' } },
        ...Object.entries(models).map(([name, model]) => ({ provide: getModelToken(name), useValue: model })),
      ],
    }).compile();

    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    // Same pipe configuration as main.ts.
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
        transformOptions: { enableImplicitConversion: true },
        exceptionFactory: validationExceptionFactory,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), airlines.deleteMany({}), users.deleteMany({})]);
  });

  afterAll(async () => {
    await app?.close();
    await connection?.close();
    await mongo?.stop();
  });

  async function scheduledFlight(cabins = [{ type: CabinType.Economy, totalSeats: 10, bookedSeats: 1, heldSeats: 1 }]) {
    const airline = await airlines.create({ name: 'EgyptAir', code: 'MS', status: ProviderStatus.Active, logo: { assetId: 'a', url: 'http://x/ms.png' } });
    return flights.create({
      flightNumber: 'MS777',
      airlineId: airline._id,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-05T10:00:00.000Z'),
      arrivalTime: new Date('2030-12-05T15:00:00.000Z'),
      departureLocalDate: '2030-12-05',
      status: FlightStatus.Scheduled,
      cabins: cabins.map((cabin) => ({ ...cabin, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 })),
    });
  }

  function search(query: Record<string, string>, cookie?: string) {
    const req = request(app.getHttpServer()).get('/api/flights/search').query(query);
    if (cookie) req.set('Cookie', cookie);
    return req;
  }

  it('lets a guest search without authentication', async () => {
    const created = await scheduledFlight();

    const response = await search(criteria).expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      items: [
        {
          flightId: created.id,
          flightNumber: 'MS777',
          airline: { id: created.airlineId.toString(), name: 'EgyptAir', code: 'MS', logoUrl: 'http://x/ms.png' },
          departureAirport: 'CAI',
          arrivalAirport: 'LHR',
          departureTime: '2030-12-05T10:00:00.000Z',
          arrivalTime: '2030-12-05T15:00:00.000Z',
          departureLocalTime: '2030-12-05T12:00',
          arrivalLocalTime: '2030-12-05T15:00',
          schedule: { departure: { utc: '2030-12-05T10:00:00Z', local: '2030-12-05T12:00:00+02:00', timeZone: 'Africa/Cairo' }, arrival: { utc: '2030-12-05T15:00:00Z', local: '2030-12-05T15:00:00+00:00', timeZone: 'Europe/London' }, durationMinutes: 300 },
          cabins: [
            {
              cabinId: created.cabins[0]._id.toString(),
              type: CabinType.Economy,
              price: 45050,
              currency: 'EGP',
              availableSeats: 8,
              freeBaggageAllowance: 1,
              maxBaggageWeightKg: 23,
            },
          ],
        },
      ],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
      criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 2 },
      currency: 'EGP',
      filters: { minPrice: null, maxPrice: null, sort: null, order: null, cabinType: null },
    });
  });

  it('lets a registered user search with the same results (a session cookie is neither required nor rejected)', async () => {
    await scheduledFlight();
    const user = await users.create({
      name: 'Traveler', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash', role: UserRole.RegisteredUser, termsAndPrivacyConsent: true,
    });

    const guest = await search(criteria).expect(200);
    const registered = await search(criteria, `access_token=session-of-${user.id}`).expect(200);

    expect(registered.body).toEqual(guest.body);
    expect(JSON.stringify(registered.body)).not.toContain(user.id);
  });

  it('returns 200 with an empty list in the same shape when nothing matches', async () => {
    await scheduledFlight();
    const response = await search({ ...criteria, passengers: '9' }).expect(200);
    expect(response.body).toEqual({
      items: [], total: 0, page: 1, limit: 10, totalPages: 0,
      criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 9 },
      currency: 'EGP',
      filters: { minPrice: null, maxPrice: null, sort: null, order: null, cabinType: null },
    });
  });

  it.each([
    ['unknown airports', { departureAirport: 'XXX' }, 'departureAirport'],
    ['malformed airport codes', { arrivalAirport: 'L1' }, 'arrivalAirport'],
    ['identical airports', { arrivalAirport: 'cai' }, 'arrivalAirport'],
    ['a malformed date', { departureDate: '05-12-2030' }, 'departureDate'],
    ['a date with a time', { departureDate: '2030-12-05T10:00' }, 'departureDate'],
    ['a non-existent date', { departureDate: '2030-02-30' }, 'departureDate'],
    ['a past date', { departureDate: '2020-01-01' }, 'departureDate'],
    ['zero passengers', { passengers: '0' }, 'passengers'],
    ['negative passengers', { passengers: '-1' }, 'passengers'],
    ['fractional passengers', { passengers: '1.5' }, 'passengers'],
    ['non-numeric passengers', { passengers: 'two' }, 'passengers'],
    ['an invalid page size', { limit: '51' }, 'limit'],
  ])('rejects %s with a field-level 400', async (_label, override, field) => {
    const response = await search({ ...criteria, ...override }).expect(400);
    expect(response.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
  });

  it('rejects missing criteria and unknown query parameters with field-level errors', async () => {
    const missing = await search({}).expect(400);
    expect(missing.body.error.map((error: { field: string }) => error.field)).toEqual(
      expect.arrayContaining(['departureAirport', 'arrivalAirport', 'departureDate', 'passengers']),
    );

    const unknown = await search({ ...criteria, cabinClass: 'Economy' }).expect(400);
    expect(unknown.body.error).toEqual([expect.objectContaining({ field: 'cabinClass' })]);
  });

  it('documents the public endpoint, its query parameters and error responses in Swagger', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const operation = document.paths['/api/flights/search'].get!;

    expect(operation.security).toBeUndefined();
    expect(operation.parameters).toEqual(expect.arrayContaining(
      ['departureAirport', 'arrivalAirport', 'departureDate', 'passengers'].map((name) =>
        expect.objectContaining({ name, in: 'query', required: true })),
    ));
    expect(Object.keys(operation.responses)).toEqual(expect.arrayContaining(['200', '400', '503']));
    expect(operation.description).toContain('NOT a reservation guarantee');
    expect(operation.description).toContain('available seats = total seats - booked seats - active (unexpired) held seats');
  });
  describe('round trip (FLT-12)', () => {
    const roundTrip = { ...criteria, tripType: 'round-trip', returnDate: '2030-12-10' };

    async function returnFlight() {
      const airline = (await airlines.findOne({ code: 'MS' }))!;
      return flights.create({
        flightNumber: 'MS778',
        airlineId: airline._id,
        departureAirport: 'LHR',
        arrivalAirport: 'CAI',
        departureTime: new Date('2030-12-10T09:00:00.000Z'),
        arrivalTime: new Date('2030-12-10T14:00:00.000Z'),
        departureLocalDate: '2030-12-10',
        status: FlightStatus.Scheduled,
        cabins: [{ type: CabinType.Business, totalSeats: 4, bookedSeats: 0, heldSeats: 0, price: 90000, currency: 'EGP', freeBaggageAllowance: 2, maxBaggageWeightKg: 32 }],
      });
    }

    it('lets a guest search a round trip and returns associated outbound and return segments with their identifiers', async () => {
      const outbound = await scheduledFlight();
      const inbound = await returnFlight();

      const response = await search(roundTrip).expect(200);

      expect(response.body).toEqual({
        tripType: 'round-trip',
        criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', returnDate: '2030-12-10', passengers: 2 },
        currency: 'EGP',
        filters: { minPrice: null, maxPrice: null, sort: null, order: null, cabinType: null },
        compatibility: { rule: 'return-departs-after-outbound-arrives', description: expect.any(String) },
        outbound: {
          items: [expect.objectContaining({ flightId: outbound.id, cabins: [expect.objectContaining({ cabinId: outbound.cabins[0]._id.toString() })] })],
          currency: 'EGP',
          total: 1, page: 1, limit: 10, totalPages: 1,
        },
        return: {
          items: [expect.objectContaining({ flightId: inbound.id, cabins: [expect.objectContaining({ cabinId: inbound.cabins[0]._id.toString(), type: 'Business' })] })],
          currency: 'EGP',
          total: 1, page: 1, limit: 10, totalPages: 1,
        },
      });
    });

    it('returns 200 with both segments empty, in the same shape, when one segment has no options', async () => {
      await scheduledFlight();
      const response = await search(roundTrip).expect(200);
      expect(response.body).toMatchObject({
        tripType: 'round-trip',
        outbound: { items: [], total: 0, page: 1, limit: 10, totalPages: 0 },
        return: { items: [], total: 0, page: 1, limit: 10, totalPages: 0 },
      });
    });

    it('keeps one-way requests and responses unchanged', async () => {
      await scheduledFlight();
      await returnFlight();
      const response = await search({ ...criteria, tripType: 'one-way' }).expect(200);
      expect(Object.keys(response.body).sort()).toEqual(['criteria', 'currency', 'filters', 'items', 'limit', 'page', 'total', 'totalPages']);
      expect(response.body).toEqual((await search(criteria).expect(200)).body);
    });

    it.each([
      ['a round trip without returnDate', { tripType: 'round-trip' }, 'returnDate'],
      ['returnDate on a one-way search', { returnDate: '2030-12-10' }, 'returnDate'],
      ['returnPage on a one-way search', { returnPage: '2' }, 'returnPage'],
      ['an unknown tripType', { tripType: 'multi-city', returnDate: '2030-12-10' }, 'tripType'],
      ['a malformed returnDate', { tripType: 'round-trip', returnDate: '10-12-2030' }, 'returnDate'],
      ['a returnDate earlier than departureDate', { tripType: 'round-trip', returnDate: '2030-12-04' }, 'returnDate'],
      ['an invalid returnLimit', { tripType: 'round-trip', returnDate: '2030-12-10', returnLimit: '51' }, 'returnLimit'],
    ])('rejects %s with a field-level 400', async (_label, override, field) => {
      const response = await search({ ...criteria, ...override }).expect(400);
      expect(response.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
    });

    it('documents the round-trip parameters and both response shapes in Swagger', () => {
      const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
      const operation = document.paths['/api/flights/search'].get!;
      expect(operation.parameters).toEqual(expect.arrayContaining(
        ['tripType', 'returnDate', 'returnPage', 'returnLimit'].map((name) => expect.objectContaining({ name, in: 'query', required: false })),
      ));
      const schema = (operation.responses['200'] as { content: Record<string, { schema: { oneOf: { $ref: string }[] } }> })
        .content['application/json'].schema;
      expect(schema.oneOf.map((entry) => entry.$ref)).toEqual([
        '#/components/schemas/OneWaySearchResponseDto',
        '#/components/schemas/RoundTripSearchResponseDto',
      ]);
      expect(operation.description).toContain('departs (UTC) after the outbound arrives');
      expect(operation.description).toContain('ONE booking with two segments, one payment and one booking reference');
    });
  });
  describe('price filter and sorting (FLT-15)', () => {
    it('filters by an inclusive price range, sorts, and echoes the criteria and filters', async () => {
      const created = await scheduledFlight([
        { type: CabinType.Economy, totalSeats: 10, bookedSeats: 0, heldSeats: 0 },
      ]);

      const atBoundary = await search({ ...criteria, minPrice: '45050', maxPrice: '45050', sort: 'price', order: 'desc' }).expect(200);
      expect(atBoundary.body).toMatchObject({
        items: [expect.objectContaining({ flightId: created.id })],
        total: 1,
        criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 2 },
        filters: { minPrice: 45050, maxPrice: 45050, sort: 'price', order: 'desc', cabinType: null },
      });

      const outside = await search({ ...criteria, minPrice: '45051' }).expect(200);
      expect(outside.body).toEqual({
        items: [], total: 0, page: 1, limit: 10, totalPages: 0,
        criteria: { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: 2 },
        currency: 'EGP',
        filters: { minPrice: 45051, maxPrice: null, sort: null, order: null, cabinType: null },
      });
    });

    it('sorts by departure time in both directions over HTTP', async () => {
      const noon = await scheduledFlight();
      const morning = await flights.create({
        ...noon.toObject(),
        _id: undefined,
        flightNumber: 'MS778',
        departureTime: new Date('2030-12-05T06:00:00.000Z'),
        arrivalTime: new Date('2030-12-05T11:00:00.000Z'),
      });
      const order = async (direction: string) =>
        (await search({ ...criteria, sort: 'departureTime', order: direction }).expect(200)).body.items
          .map((item: { flightId: string }) => item.flightId);

      expect(await order('asc')).toEqual([morning.id, noon.id]);
      expect(await order('desc')).toEqual([noon.id, morning.id]);
    });

    it.each([
      ['a negative minPrice', { minPrice: '-1' }, 'minPrice'],
      ['a non-numeric minPrice', { minPrice: 'cheap' }, 'minPrice'],
      ['a fractional maxPrice (prices are whole minor units)', { maxPrice: '450.5' }, 'maxPrice'],
      ['a negative maxPrice', { maxPrice: '-5' }, 'maxPrice'],
      ['minPrice greater than maxPrice', { minPrice: '500', maxPrice: '499' }, 'minPrice'],
      ['an unsupported sort', { sort: 'rating' }, 'sort'],
      ['an unsupported order', { sort: 'price', order: 'up' }, 'order'],
      ['order without sort', { order: 'desc' }, 'order'],
      ['a client-supplied currency', { currency: 'USD' }, 'currency'],
    ])('rejects %s with a field-level 400', async (_label, override, field) => {
      const response = await search({ ...criteria, ...override }).expect(400);
      expect(response.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
    });

    it('filters by cabin class (FLT-12(c)) over HTTP, rejects an unknown class, and documents it in Swagger', async () => {
      const created = await scheduledFlight([
        { type: CabinType.Economy, totalSeats: 10, bookedSeats: 0, heldSeats: 0 },
        { type: CabinType.Business, totalSeats: 4, bookedSeats: 0, heldSeats: 0 },
      ]);

      const business = await search({ ...criteria, cabinType: 'Business' }).expect(200);
      expect(business.body.items).toEqual([expect.objectContaining({
        flightId: created.id,
        cabins: [expect.objectContaining({ type: 'Business' })],
      })]);
      expect(business.body.filters).toEqual({ minPrice: null, maxPrice: null, sort: null, order: null, cabinType: 'Business' });

      const first = await search({ ...criteria, cabinType: 'First' }).expect(200);
      expect(first.body).toMatchObject({ items: [], total: 0, filters: { cabinType: 'First' } });

      const invalid = await search({ ...criteria, cabinType: 'Luxury' }).expect(400);
      expect(invalid.body.error).toEqual([expect.objectContaining({ field: 'cabinType' })]);

      const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
      const parameter = (document.paths['/api/flights/search'].get!.parameters as unknown as { name: string; required: boolean; schema: { enum?: string[] } }[])
        .find((entry) => entry.name === 'cabinType');
      expect(parameter).toMatchObject({ required: false, schema: { enum: ['Economy', 'Premium Economy', 'Business', 'First'] } });
      expect(document.paths['/api/flights/search'].get!.description).toContain('Cabin-class filter (FLT-12(c))');
    });

    it('applies to round trips and echoes the filters there', async () => {
      await scheduledFlight();
      const response = await search({ ...criteria, tripType: 'round-trip', returnDate: '2030-12-10', maxPrice: '50000', sort: 'duration' }).expect(200);
      expect(response.body).toMatchObject({
        tripType: 'round-trip',
        filters: { minPrice: null, maxPrice: 50000, sort: 'duration', order: 'asc', cabinType: null },
        outbound: { items: [], total: 0 },
        return: { items: [], total: 0 },
      });
    });

    it('documents the new parameters in Swagger', () => {
      const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
      const operation = document.paths['/api/flights/search'].get!;
      const parameters = operation.parameters as unknown as { name: string; required: boolean; description?: string; schema: Record<string, unknown> }[];
      const param = (name: string) => parameters.find((entry) => entry.name === name)!;
      // FLT-12(b): passengers counts seat-taking passengers; infants occupy no seat.
      expect(param('passengers').description).toContain('infants (under 2) occupy no seat');
      expect(param('minPrice')).toMatchObject({ required: false, schema: expect.objectContaining({ type: 'integer', minimum: 0 }) });
      expect(param('maxPrice')).toMatchObject({ required: false, schema: expect.objectContaining({ type: 'integer', minimum: 0 }) });
      expect(param('sort')).toMatchObject({ required: false, schema: expect.objectContaining({ enum: ['price', 'duration', 'departureTime'] }) });
      expect(param('order')).toMatchObject({ required: false, schema: expect.objectContaining({ enum: ['asc', 'desc'], default: 'asc' }) });
      expect(operation.description).toContain('inclusive fares per passenger');
      expect(operation.description).toContain('arrivalTime - departureTime in UTC');
      expect(operation.description).toContain('sort=departureTime orders by the UTC departure');
      expect(operation.description).toContain('Ties are always broken by earlier departureTime, then flight ID');
    });
  });
});
