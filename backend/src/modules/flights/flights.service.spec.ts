import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { loadReferenceDatasets, seedReferenceData } from '../../database/seeds/reference-data.seeder';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { AirportReferenceService } from './airport-reference.service';
import { CreateFlightDto } from './dto/create-flight.dto';
import { FlightStatus } from './flight-status';
import { FlightsService } from './flights.service';
import { Flight, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

describe('FlightsService.create (FLT-03)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let users: Model<User>;
  let airlines: Model<Airline>;
  let service: FlightsService;
  let egyptAir: Types.ObjectId;
  let moderator: AuthenticatedUser;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-flights-test' }).asPromise();
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    const airports = connection.model(Airport.name, AirportSchema) as unknown as Model<Airport>;
    const cities = connection.model(City.name, CitySchema) as unknown as Model<City>;
    const countries = connection.model(Country.name, CountrySchema) as unknown as Model<Country>;
    const attractions = connection.model(Attraction.name, AttractionSchema) as unknown as Model<Attraction>;
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());
    service = new FlightsService(new AirportReferenceService(airports, cities, countries), flights, users, airlines);
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), users.deleteMany({}), airlines.deleteMany({})]);
    await flights.createIndexes();
    egyptAir = await airline('MS');
    moderator = await account(UserRole.AirlineModerator, egyptAir);
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function airline(code: string, status = ProviderStatus.Active): Promise<Types.ObjectId> {
    const created = await airlines.create({ name: `${code} Airline`, code, status, logo: { assetId: 'a', url: 'http://x/y.png' } });
    return created._id;
  }

  async function account(role: UserRole, assignedProviderId: Types.ObjectId | null = null): Promise<AuthenticatedUser> {
    const user = await users.create({
      name: role,
      email: `${new Types.ObjectId()}@example.com`,
      passwordHash: 'hash',
      role,
      termsAndPrivacyConsent: true,
      assignedProviderId,
    });
    return { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false };
  }

  function flight(overrides: Partial<CreateFlightDto> = {}): CreateFlightDto {
    return {
      flightNumber: 'MS985',
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: '2030-12-01T14:30',
      arrivalTime: '2030-12-01T18:45',
      ...overrides,
    };
  }

  async function expectFieldErrors(promise: Promise<unknown>, fields: string[]) {
    const error = await promise.then(() => undefined, (caught: unknown) => caught);
    expect(error).toBeInstanceOf(BadRequestException);
    const response = (error as BadRequestException).getResponse() as { errors: { field: string }[] };
    expect(response.errors.map((entry) => entry.field).sort()).toEqual([...fields].sort());
    expect(await flights.countDocuments()).toBe(0);
  }

  it('creates a Scheduled flight for the moderator\'s own airline with UTC times', async () => {
    const created = await service.create(moderator, flight());

    expect(created).toEqual({
      id: expect.any(String),
      flightNumber: 'MS985',
      airlineId: egyptAir.toString(),
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: '2030-12-01T12:30:00.000Z', // Cairo UTC+2
      arrivalTime: '2030-12-01T18:45:00.000Z', // London GMT in December
      departureLocalTime: '2030-12-01T14:30',
      arrivalLocalTime: '2030-12-01T18:45',
      schedule: { departure: { utc: '2030-12-01T12:30:00Z', local: '2030-12-01T14:30:00+02:00', timeZone: 'Africa/Cairo' }, arrival: { utc: '2030-12-01T18:45:00Z', local: '2030-12-01T18:45:00+00:00', timeZone: 'Europe/London' }, durationMinutes: 375 },
      status: FlightStatus.Scheduled,
    });
    const stored = await flights.findById(created.id).lean();
    expect(stored).toMatchObject({
      airlineId: egyptAir,
      departureTime: new Date('2030-12-01T12:30:00.000Z'),
      arrivalTime: new Date('2030-12-01T18:45:00.000Z'),
      departureLocalDate: '2030-12-01',
      status: FlightStatus.Scheduled,
    });
    expect(Object.keys(stored!)).not.toEqual(expect.arrayContaining(['time_zone', 'city_id', 'country_code']));
  });

  it('takes the airline from the persisted assignment, ignoring any client-supplied airline', async () => {
    const emirates = await airline('EK');
    const spoofedActor = { ...moderator, assignedProviderId: emirates.toString() } as AuthenticatedUser;
    const spoofedInput = { ...flight(), airlineId: emirates.toString() } as CreateFlightDto;

    const created = await service.create(spoofedActor, spoofedInput);
    expect(created.airlineId).toBe(egyptAir.toString());
    expect(await flights.countDocuments({ airlineId: emirates })).toBe(0);
  });

  it('converts DST and cross-date-line times correctly (summer London, New York, Tokyo)', async () => {
    const summer = await service.create(moderator, flight({
      flightNumber: 'MS1',
      departureAirport: 'LHR',
      arrivalAirport: 'JFK',
      departureTime: '2030-07-15T10:00', // BST, UTC+1
      arrivalTime: '2030-07-15T13:00', // EDT, UTC-4
    }));
    expect(summer).toMatchObject({ departureTime: '2030-07-15T09:00:00.000Z', arrivalTime: '2030-07-15T17:00:00.000Z' });

    const winter = await service.create(moderator, flight({
      flightNumber: 'MS2',
      departureAirport: 'LHR',
      arrivalAirport: 'JFK',
      departureTime: '2030-01-15T10:00', // GMT
      arrivalTime: '2030-01-15T13:00', // EST, UTC-5
    }));
    expect(winter).toMatchObject({ departureTime: '2030-01-15T10:00:00.000Z', arrivalTime: '2030-01-15T18:00:00.000Z' });

    const eastbound = await service.create(moderator, flight({
      flightNumber: 'MS3',
      departureAirport: 'CAI',
      arrivalAirport: 'HND',
      departureTime: '2030-01-15T23:00', // UTC+2
      arrivalTime: '2030-01-16T17:00', // UTC+9, next local day
    }));
    expect(eastbound).toMatchObject({ departureTime: '2030-01-15T21:00:00.000Z', arrivalTime: '2030-01-16T08:00:00.000Z' });
  });

  it('accepts an arrival whose local string is earlier than the departure string but later in UTC', async () => {
    const created = await service.create(moderator, flight({
      flightNumber: 'MS4',
      departureAirport: 'HND',
      arrivalAirport: 'JFK',
      departureTime: '2030-01-15T18:00', // 09:00Z
      arrivalTime: '2030-01-15T17:00', // 22:00Z: "earlier" local string, 13h later in reality
    }));
    expect(created).toMatchObject({ departureTime: '2030-01-15T09:00:00.000Z', arrivalTime: '2030-01-15T22:00:00.000Z' });
  });

  it('rejects an arrival whose local string is later than the departure string but not later in UTC', async () => {
    await expectFieldErrors(service.create(moderator, flight({
      departureAirport: 'JFK',
      arrivalAirport: 'CAI',
      departureTime: '2030-01-15T10:00', // 15:00Z
      arrivalTime: '2030-01-15T16:00', // 14:00Z: "later" local string, earlier in reality
    })), ['arrivalTime']);
  });

  it('rejects an arrival equal to the departure instant', async () => {
    await expectFieldErrors(service.create(moderator, flight({
      departureAirport: 'CAI',
      arrivalAirport: 'DXB',
      departureTime: '2030-01-15T10:00', // 08:00Z
      arrivalTime: '2030-01-15T12:00', // 08:00Z
    })), ['arrivalTime']);
  });

  it('rejects a past departure', async () => {
    await expectFieldErrors(service.create(moderator, flight({
      departureTime: '2020-01-15T10:00',
      arrivalTime: '2020-01-15T14:00',
    })), ['departureTime']);
  });

  it('rejects local times skipped or repeated by daylight saving at the airport', async () => {
    await expectFieldErrors(service.create(moderator, flight({
      departureAirport: 'LHR',
      arrivalAirport: 'CAI',
      departureTime: '2030-03-31T01:30', // does not exist in London
      arrivalTime: '2030-03-31T09:00',
    })), ['departureTime']);
    await expectFieldErrors(service.create(moderator, flight({
      departureAirport: 'CAI',
      arrivalAirport: 'JFK',
      departureTime: '2030-11-02T20:00',
      arrivalTime: '2030-11-03T01:30', // occurs twice in New York
    })), ['arrivalTime']);
  });

  it('rejects unknown and identical airports', async () => {
    await expectFieldErrors(service.create(moderator, flight({ departureAirport: 'XXX' })), ['departureAirport']);
    await expectFieldErrors(service.create(moderator, flight({ arrivalAirport: 'LAX' })), ['arrivalAirport']);
    await expectFieldErrors(service.create(moderator, flight({ arrivalAirport: 'CAI' })), ['arrivalAirport']);
  });

  it('reports every invalid field together and saves nothing', async () => {
    await expectFieldErrors(service.create(moderator, flight({
      flightNumber: 'EK1',
      departureAirport: 'XXX',
      arrivalAirport: 'ZZZ',
    })), ['flightNumber', 'departureAirport', 'arrivalAirport']);
  });

  it("rejects a flight number that does not start with the moderator's airline code", async () => {
    await expectFieldErrors(service.create(moderator, flight({ flightNumber: 'EK985' })), ['flightNumber']);
  });

  it('rejects a duplicate flight number for the same airline on the same local departure date', async () => {
    await service.create(moderator, flight());
    const duplicate = service.create(moderator, flight({ departureTime: '2030-12-01T22:00', arrivalTime: '2030-12-02T03:00' }));
    await expect(duplicate).rejects.toBeInstanceOf(ConflictException);
    await expect(duplicate).rejects.toMatchObject({ response: { errors: [{ field: 'flightNumber' }] } });
    expect(await flights.countDocuments()).toBe(1);
  });

  it('uses the departure airport local date, not the UTC date, for duplicates', async () => {
    // 2030-12-01T23:30 in Tokyo is 14:30Z on 1 Dec; 2030-12-02T00:30 Tokyo is 15:30Z on 1 Dec (same UTC date).
    await service.create(moderator, flight({ departureAirport: 'HND', arrivalAirport: 'DXB', departureTime: '2030-12-01T23:30', arrivalTime: '2030-12-02T05:00' }));
    await expect(service.create(moderator, flight({ departureAirport: 'HND', arrivalAirport: 'DXB', departureTime: '2030-12-02T00:30', arrivalTime: '2030-12-02T06:00' })))
      .resolves.toMatchObject({ flightNumber: 'MS985' });
    expect(await flights.countDocuments()).toBe(2);
  });

  it('allows the same flight number on a different date or for a different airline', async () => {
    await service.create(moderator, flight());
    await expect(service.create(moderator, flight({ departureTime: '2030-12-02T14:30', arrivalTime: '2030-12-02T18:45' })))
      .resolves.toMatchObject({ flightNumber: 'MS985' });

    const otherMs = await airline('M1');
    const otherModerator = await account(UserRole.AirlineModerator, otherMs);
    await expect(service.create(otherModerator, flight({ flightNumber: 'M1985' }))).resolves.toBeDefined();
    // Same flight number string under another airline (identical prefix codes are impossible: codes are unique).
    await flights.create({
      flightNumber: 'MS985',
      airlineId: otherMs,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-01T12:30:00Z'),
      arrivalTime: new Date('2030-12-01T18:45:00Z'),
      departureLocalDate: '2030-12-01',
    });
    expect(await flights.countDocuments({ flightNumber: 'MS985' })).toBe(3);
  });

  it('backs duplicate detection with a unique index for concurrent requests', async () => {
    const results = await Promise.allSettled([
      service.create(moderator, flight()),
      service.create(moderator, flight()),
      service.create(moderator, flight()),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected').map((result) => (result as PromiseRejectedResult).reason))
      .toEqual([expect.any(ConflictException), expect.any(ConflictException)]);
    expect(await flights.countDocuments()).toBe(1);
  });

  it('forbids moderators who are unassigned, assigned to a missing airline, or whose airline is deactivated', async () => {
    const unassigned = await account(UserRole.AirlineModerator);
    await expect(service.create(unassigned, flight())).rejects.toBeInstanceOf(ForbiddenException);

    const orphan = await account(UserRole.AirlineModerator, new Types.ObjectId());
    await expect(service.create(orphan, flight())).rejects.toBeInstanceOf(ForbiddenException);

    const suspended = await airline('SV', ProviderStatus.Deactivated);
    const suspendedModerator = await account(UserRole.AirlineModerator, suspended);
    await expect(service.create(suspendedModerator, flight({ flightNumber: 'SV985' })))
      .rejects.toThrow('Your airline has been deactivated and cannot create flights');
    expect(await flights.countDocuments()).toBe(0);
  });
});
