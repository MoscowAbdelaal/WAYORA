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
    expect(response.body).toEqual({ items: [], total: 0, page: 1, limit: 10, totalPages: 0 });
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
});
