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
import { FlightCancellationPolicyService } from '../src/modules/flights/flight-cancellation-policy.service';
import { FlightDetailsController } from '../src/modules/flights/flight-details.controller';
import { FlightDetailsService } from '../src/modules/flights/flight-details.service';
import { FlightSearchController } from '../src/modules/flights/flight-search.controller';
import { FlightSearchService } from '../src/modules/flights/flight-search.service';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { Flight, FlightSchema } from '../src/modules/flights/schemas/flight.schema';

jest.setTimeout(120_000);

describe('GET /api/flights/:id (e2e, FLT-17)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  // Mixed model types; each use site casts to its concrete Model<T>.
  let models: Record<string, any>;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let users: Model<User>;
  let app: INestApplication<App>;
  let airlineCounter = 0;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-flight-details-e2e' }).asPromise();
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
      { airports: models[Airport.name], cities: models[City.name], countries: models[Country.name], attractions: models[Attraction.name] },
      await loadReferenceDatasets(),
    );

    const fixture = await Test.createTestingModule({
      // Same order as FlightsModule: search before details.
      controllers: [FlightSearchController, FlightDetailsController],
      providers: [
        FlightSearchService,
        FlightDetailsService,
        FlightCancellationPolicyService,
        AirportReferenceService,
        { provide: PlatformCurrencyService, useValue: { getCurrency: async () => 'EGP' } },
        ...Object.entries(models).map(([name, model]) => ({ provide: getModelToken(name), useValue: model })),
      ],
    }).compile();

    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true, transform: true, forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true }, exceptionFactory: validationExceptionFactory,
    }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), airlines.deleteMany({}), users.deleteMany({})]);
    airlineCounter = 0;
  });

  afterAll(async () => {
    await app?.close();
    await connection?.close();
    await mongo?.stop();
  });

  async function publicFlight(overrides: Record<string, unknown> = {}, airlineStatus = ProviderStatus.Active) {
    const code = `M${airlineCounter++ % 10}`;
    const airline = await airlines.create({ name: 'EgyptAir', code, status: airlineStatus, logo: { assetId: 'a', url: 'http://x/ms.png' } });
    return flights.create({
      flightNumber: `${code}777`, airlineId: airline._id, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-05T10:00:00.000Z'), arrivalTime: new Date('2030-12-05T15:15:00.000Z'),
      departureLocalDate: '2030-12-05', status: FlightStatus.Scheduled,
      cabins: [{ type: CabinType.Economy, totalSeats: 10, bookedSeats: 2, heldSeats: 1, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }],
      ...overrides,
    });
  }

  const get = (id: string, cookie?: string) => {
    const req = request(app.getHttpServer()).get(`/api/flights/${id}`);
    if (cookie) req.set('Cookie', cookie);
    return req;
  };

  it('lets a guest open a public flight without authentication', async () => {
    const created = await publicFlight();

    const response = await get(created.id).expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toMatchObject({
      flightId: created.id,
      flightNumber: 'M0777',
      departure: { airport: { iataCode: 'CAI', city: { name: 'Cairo' }, country: { name: 'Egypt' } }, localTime: '2030-12-05T12:00', utcOffset: '+02:00' },
      arrival: { airport: { iataCode: 'LHR', city: { name: 'London' }, country: { name: 'United Kingdom' } }, localTime: '2030-12-05T15:15' },
      durationMinutes: 315,
      cabins: [{ type: 'Economy', price: 45050, currency: 'EGP', availableSeats: 7, soldOut: false, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }],
      cancellationPolicy: { configured: false, tiers: [] },
    });
  });

  it('gives registered users the same response (a session cookie is neither required nor rejected)', async () => {
    const created = await publicFlight();
    const user = await users.create({
      name: 'Traveler', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash', role: UserRole.RegisteredUser, termsAndPrivacyConsent: true,
    });
    const guest = await get(created.id).expect(200);
    const registered = await get(created.id, `access_token=session-of-${user.id}`).expect(200);
    expect(registered.body).toEqual(guest.body);
  });

  it('returns an identical 404 for hidden, unknown and malformed IDs', async () => {
    const cancelled = await publicFlight({ status: FlightStatus.Cancelled });
    const deactivated = await publicFlight({}, ProviderStatus.Deactivated);
    // Still stored as Scheduled, but its departure time has passed.
    const departed = await publicFlight({ departureTime: new Date('2020-01-01T08:00:00.000Z'), arrivalTime: new Date('2020-01-01T12:00:00.000Z'), departureLocalDate: '2020-01-01' });

    const bodies = [];
    for (const id of [cancelled.id, deactivated.id, departed.id, new Types.ObjectId().toString(), 'not-an-id']) {
      const response = await get(id).expect(404);
      bodies.push({ statusCode: response.body.statusCode, message: response.body.message });
    }
    expect(new Set(bodies.map((body) => JSON.stringify(body)))).toEqual(new Set([JSON.stringify({ statusCode: 404, message: 'Flight not found' })]));
  });

  it('keeps GET /api/flights/search routed to search, not treated as a flight ID', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/flights/search')
      .query({ departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', passengers: '1' })
      .expect(200);
    expect(response.body).toHaveProperty('items');
  });

  it('documents the public endpoint, the visibility rules and the 404 in Swagger', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const operation = document.paths['/api/flights/{id}'].get!;
    expect(operation.security).toBeUndefined();
    expect(Object.keys(operation.responses)).toEqual(expect.arrayContaining(['200', '404', '503']));
    expect(operation.description).toContain('durationMinutes` = arrival time - departure time in UTC');
    expect(operation.description).toContain('availableSeats = total seats - booked seats - active');
    expect(operation.description).toContain('return the same 404');
  });
});
