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
import { FlightBookingStatus } from '../src/modules/flight-bookings/flight-booking-status';
import { FlightBooking, FlightBookingSchema } from '../src/modules/flight-bookings/schemas/flight-booking.schema';
import { AirportReferenceService } from '../src/modules/flights/airport-reference.service';
import { CabinType } from '../src/modules/flights/cabin-type';
import { FlightCancellationPolicyService } from '../src/modules/flights/flight-cancellation-policy.service';
import { FlightDetailsController } from '../src/modules/flights/flight-details.controller';
import { FlightDetailsService } from '../src/modules/flights/flight-details.service';
import { FlightSeatsController } from '../src/modules/flights/flight-seats.controller';
import { FlightSeatsService } from '../src/modules/flights/flight-seats.service';
import { FlightStatus } from '../src/modules/flights/flight-status';
import { Flight, FlightSchema } from '../src/modules/flights/schemas/flight.schema';
import { FlightSeatAssignment, FlightSeatAssignmentSchema } from '../src/modules/flights/schemas/flight-seat-assignment.schema';

jest.setTimeout(120_000);

// FLT-19 (#159) makes booking passengers required; ignored by the current minimal booking schema.
const WITH_PASSENGER: Record<string, unknown> = {
  passengers: [{ firstName: 'Test', lastName: 'Passenger', email: 'passenger@example.com', extraBags: 0 }],
};

describe('GET /api/flights/:id/seats (e2e, FLT-28)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  // Mixed model types; each use site casts to its concrete Model<T>.
  let models: Record<string, any>;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let bookings: Model<FlightBooking>;
  let assignments: Model<FlightSeatAssignment>;
  let app: INestApplication<App>;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-seats-e2e' }).asPromise();
    models = {
      [Airport.name]: connection.model(Airport.name, AirportSchema),
      [City.name]: connection.model(City.name, CitySchema),
      [Country.name]: connection.model(Country.name, CountrySchema),
      [Attraction.name]: connection.model(Attraction.name, AttractionSchema),
      [Flight.name]: connection.model(Flight.name, FlightSchema),
      [Airline.name]: connection.model(Airline.name, AirlineSchema),
      [FlightBooking.name]: connection.model(FlightBooking.name, FlightBookingSchema),
      [FlightSeatAssignment.name]: connection.model(FlightSeatAssignment.name, FlightSeatAssignmentSchema),
    };
    flights = models[Flight.name] as Model<Flight>;
    airlines = models[Airline.name] as Model<Airline>;
    bookings = models[FlightBooking.name] as Model<FlightBooking>;
    assignments = models[FlightSeatAssignment.name] as Model<FlightSeatAssignment>;
    // Flight details (mounted alongside) needs the airport reference data.
    await seedReferenceData(
      { airports: models[Airport.name], cities: models[City.name], countries: models[Country.name], attractions: models[Attraction.name] },
      await loadReferenceDatasets(),
    );

    const fixture = await Test.createTestingModule({
      // Details (GET /flights/:id) is mounted too, to show both routes coexist.
      controllers: [FlightDetailsController, FlightSeatsController],
      providers: [
        FlightSeatsService,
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
    await Promise.all([flights, airlines, bookings, assignments].map((model) => (model as Model<unknown>).deleteMany({})));
  });

  afterAll(async () => {
    await app?.close();
    await connection?.close();
    await mongo?.stop();
  });

  async function flight(overrides: Record<string, unknown> = {}, airlineStatus = ProviderStatus.Active) {
    const airline = await airlines.create({ name: 'EgyptAir', code: `M${await airlines.countDocuments()}`, status: airlineStatus, logo: { assetId: 'a', url: 'http://x/ms.png' } });
    return flights.create({
      flightNumber: `${airline.code}777`, airlineId: airline._id, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-05T10:00:00.000Z'), arrivalTime: new Date('2030-12-05T15:00:00.000Z'),
      departureLocalDate: '2030-12-05', status: FlightStatus.Scheduled,
      cabins: [{ type: CabinType.Business, totalSeats: 6, bookedSeats: 1, heldSeats: 0, price: 90000, currency: 'EGP', freeBaggageAllowance: 2, maxBaggageWeightKg: 32 }],
      ...overrides,
    });
  }

  const seatMap = (id: string) => request(app.getHttpServer()).get(`/api/flights/${id}/seats`);

  it('lets a guest see which seats are available, without revealing who holds a seat', async () => {
    const created = await flight();
    const booking = await bookings.create({
      userId: new Types.ObjectId(), flightId: created._id, cabinId: created.cabins[0]._id, seats: 1,
      status: FlightBookingStatus.Confirmed, totalAmount: { value: 90000, currency: 'EGP' }, ...WITH_PASSENGER,
    });
    await assignments.create({
      flightId: created._id, cabinId: created.cabins[0]._id, seatId: '1C', bookingId: booking._id, passengerId: new Types.ObjectId(), assignedAt: new Date(),
    });

    const response = await seatMap(created.id).expect(200);

    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body).toEqual({
      flightId: created.id,
      cabins: [{
        cabinId: created.cabins[0]._id.toString(),
        type: 'Business',
        seatLetters: ['A', 'C', 'D', 'F'],
        rows: 2,
        seats: [
          { seatId: '1A', row: 1, letter: 'A', available: true },
          { seatId: '1C', row: 1, letter: 'C', available: false },
          { seatId: '1D', row: 1, letter: 'D', available: true },
          { seatId: '1F', row: 1, letter: 'F', available: true },
          { seatId: '2A', row: 2, letter: 'A', available: true },
          { seatId: '2C', row: 2, letter: 'C', available: true },
        ],
      }],
    });
    expect(JSON.stringify(response.body)).not.toContain(booking.id);
  });

  it('returns an identical 404 for hidden, unknown and malformed flights, and leaves GET /flights/:id working', async () => {
    const visible = await flight();
    const ids = [
      (await flight({ status: FlightStatus.Cancelled })).id,
      (await flight({}, ProviderStatus.Deactivated)).id,
      (await flight({ departureTime: new Date('2020-01-01T08:00:00.000Z'), arrivalTime: new Date('2020-01-01T12:00:00.000Z'), departureLocalDate: '2020-01-01' })).id,
      new Types.ObjectId().toString(),
      'not-an-id',
    ];

    for (const id of ids) {
      const response = await seatMap(id).expect(404);
      expect({ statusCode: response.body.statusCode, message: response.body.message }).toEqual({ statusCode: 404, message: 'Flight not found' });
    }
    await request(app.getHttpServer()).get(`/api/flights/${visible.id}`).expect(200);
  });

  it('documents the endpoint as public and optional in Swagger', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    const operation = document.paths['/api/flights/{id}/seats'].get!;
    expect(operation.security).toBeUndefined();
    expect(operation.summary).toContain('FLT-28, optional');
    expect(Object.keys(operation.responses)).toEqual(expect.arrayContaining(['200', '404', '503']));
    expect(operation.description).toContain('never who holds it');
    expect(operation.description).toContain('rechecked atomically when a seat is selected');
  });
});
