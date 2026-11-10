import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { AirportReferenceService } from './airport-reference.service';
import { CabinType } from './cabin-type';
import { CabinConfigurationDto } from './dto/configure-cabins.dto';
import { FlightCabinsService } from './flight-cabins.service';
import { FlightStatus } from './flight-status';
import { FlightsService } from './flights.service';
import { Flight, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

describe('FlightCabinsService (FLT-04)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let users: Model<User>;
  let airlines: Model<Airline>;
  let service: FlightCabinsService;
  let egyptAir: Types.ObjectId;
  let moderator: AuthenticatedUser;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-cabins-test' }).asPromise();
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    const flightsService = new FlightsService({} as AirportReferenceService, flights, users, airlines);
    service = new FlightCabinsService(flightsService, platformCurrency, flights);
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), users.deleteMany({}), airlines.deleteMany({})]);
    egyptAir = await airline('MS');
    moderator = await account(UserRole.AirlineModerator, egyptAir);
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function airline(code: string, status = ProviderStatus.Active): Promise<Types.ObjectId> {
    return (await airlines.create({ name: `${code} Air`, code, status, logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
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

  async function flight(airlineId = egyptAir, status = FlightStatus.Scheduled): Promise<string> {
    const created = await flights.create({
      flightNumber: `MS${Math.floor(Math.random() * 9000) + 1000}`,
      airlineId,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-01T12:30:00Z'),
      arrivalTime: new Date('2030-12-01T18:45:00Z'),
      departureLocalDate: '2030-12-01',
      status,
    });
    return created.id;
  }

  function cabin(type: CabinType, overrides: Partial<CabinConfigurationDto> = {}): CabinConfigurationDto {
    return { type, totalSeats: 150, price: 45050, freeBaggageAllowance: 1, maxBaggageWeightKg: 23, ...overrides };
  }

  async function storedCabins(flightId: string) {
    return (await flights.findById(flightId).lean())!.cabins;
  }

  it('adds all four categories for the moderator\'s own flight and stores every field', async () => {
    const flightId = await flight();
    const result = await service.addCabins(moderator, flightId, {
      cabins: [
        cabin(CabinType.Economy, { totalSeats: 150, price: 45050, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }),
        cabin(CabinType.PremiumEconomy, { totalSeats: 40, price: 89900, freeBaggageAllowance: 2, maxBaggageWeightKg: 23 }),
        cabin(CabinType.Business, { totalSeats: 24, price: 250000, freeBaggageAllowance: 2, maxBaggageWeightKg: 32 }),
        cabin(CabinType.First, { totalSeats: 8, price: 600000, freeBaggageAllowance: 3, maxBaggageWeightKg: 32.5 }),
      ],
    });

    expect(result.flightId).toBe(flightId);
    expect(result.cabins.map((entry) => entry.type)).toEqual(['Economy', 'Premium Economy', 'Business', 'First']);
    expect(result.cabins[0]).toEqual({
      id: expect.any(String),
      type: 'Economy',
      totalSeats: 150,
      price: 45050,
      currency: 'EGP',
      freeBaggageAllowance: 1,
      maxBaggageWeightKg: 23,
    });
    const stored = await storedCabins(flightId);
    expect(stored).toHaveLength(4);
    expect(stored[3]).toMatchObject({ type: 'First', totalSeats: 8, price: 600000, freeBaggageAllowance: 3, maxBaggageWeightKg: 32.5 });
    expect(stored[0].currency).toBe('EGP');
  });

  it('allows a free baggage allowance of zero bags', async () => {
    const flightId = await flight();
    await expect(service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Economy, { freeBaggageAllowance: 0 })] }))
      .resolves.toMatchObject({ cabins: [{ freeBaggageAllowance: 0 }] });
  });

  it('adds further categories in later requests', async () => {
    const flightId = await flight();
    await service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Economy)] });
    const result = await service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Business)] });
    expect(result.cabins.map((entry) => entry.type)).toEqual(['Economy', 'Business']);
  });

  it('rejects a category that already exists on the flight and saves none of the request', async () => {
    const flightId = await flight();
    await service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Economy)] });

    const attempt = service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Business), cabin(CabinType.Economy)] });
    await expect(attempt).rejects.toBeInstanceOf(ConflictException);
    await expect(attempt).rejects.toMatchObject({ response: { message: ['This flight already has a cabin for: Economy'] } });
    expect((await storedCabins(flightId)).map((entry) => entry.type)).toEqual(['Economy']);
  });

  it('lets only one of several concurrent requests add the same category', async () => {
    const flightId = await flight();
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () => service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Economy)] })),
    );
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected').every(
      (result) => (result as PromiseRejectedResult).reason instanceof ConflictException,
    )).toBe(true);
    expect(await storedCabins(flightId)).toHaveLength(1);
  });

  it('keeps concurrent requests for different categories all-or-nothing', async () => {
    const flightId = await flight();
    const results = await Promise.allSettled([
      service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Economy), cabin(CabinType.Business)] }),
      service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Business), cabin(CabinType.First)] }),
    ]);
    const stored = (await storedCabins(flightId)).map((entry) => entry.type).sort();
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect([['Business', 'Economy'], ['Business', 'First']]).toContainEqual(stored);
  });

  it("forbids configuring another airline's flight", async () => {
    const emirates = await airline('EK');
    const flightId = await flight(emirates);
    await expect(service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Economy)] }))
      .rejects.toThrow("You can only configure cabins for your own airline's flights");
    expect(await storedCabins(flightId)).toHaveLength(0);
  });

  it('ignores client-supplied airline data and uses the persisted assignment', async () => {
    const emirates = await airline('EK');
    const flightId = await flight(emirates);
    const spoofed = { ...moderator, assignedProviderId: emirates.toString() } as AuthenticatedUser;
    await expect(service.addCabins(spoofed, flightId, { cabins: [cabin(CabinType.Economy)] }))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('forbids unassigned moderators and deactivated airlines', async () => {
    const flightId = await flight();
    await expect(service.addCabins(await account(UserRole.AirlineModerator), flightId, { cabins: [cabin(CabinType.Economy)] }))
      .rejects.toBeInstanceOf(ForbiddenException);

    const suspended = await airline('SV', ProviderStatus.Deactivated);
    const suspendedFlight = await flight(suspended);
    await expect(service.addCabins(await account(UserRole.AirlineModerator, suspended), suspendedFlight, { cabins: [cabin(CabinType.Economy)] }))
      .rejects.toThrow('Your airline has been deactivated and cannot configure cabins');
  });

  it.each([FlightStatus.Departed, FlightStatus.Cancelled])('rejects configuring a %s flight with 409', async (status) => {
    const flightId = await flight(egyptAir, status);
    await expect(service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Economy)] }))
      .rejects.toThrow(`Cabins can only be configured for Scheduled flights; this flight is ${status}`);
    expect(await storedCabins(flightId)).toHaveLength(0);
  });

  it('returns 404 for a missing or malformed flight ID', async () => {
    await expect(service.addCabins(moderator, new Types.ObjectId().toString(), { cabins: [cabin(CabinType.Economy)] }))
      .rejects.toBeInstanceOf(NotFoundException);
    await expect(service.addCabins(moderator, 'not-an-id', { cabins: [cabin(CabinType.Economy)] }))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects values that bypass DTO validation at the schema level, saving nothing', async () => {
    const flightId = await flight();
    await expect(service.addCabins(moderator, flightId, {
      cabins: [cabin(CabinType.Economy), cabin(CabinType.Business, { totalSeats: 1.5 })],
    })).rejects.toThrow();
    await expect(service.addCabins(moderator, flightId, {
      cabins: [cabin(CabinType.Economy, { maxBaggageWeightKg: 0 })],
    })).rejects.toThrow();
    expect(await storedCabins(flightId)).toHaveLength(0);
  });

  describe('getFlightCabins (downstream read access)', () => {
    it('returns the configured cabins of a flight', async () => {
      const flightId = await flight();
      const added = await service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Economy), cabin(CabinType.First, { price: 600000 })] });
      await expect(service.getFlightCabins(flightId)).resolves.toEqual(added);
    });

    it('returns an empty list for a flight without cabins and 404 for unknown flights', async () => {
      const flightId = await flight();
      await expect(service.getFlightCabins(flightId)).resolves.toEqual({ flightId, cabins: [] });
      await expect(service.getFlightCabins(new Types.ObjectId().toString())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('fails closed when stored prices do not match the configured platform currency', async () => {
      const flightId = await flight();
      await service.addCabins(moderator, flightId, { cabins: [cabin(CabinType.Economy)] });
      (platformCurrency.getCurrency as jest.Mock).mockResolvedValueOnce('USD');
      await expect(service.getFlightCabins(flightId)).rejects.toThrow(
        'Stored cabin currency EGP does not match configured platform currency USD',
      );
    });
  });
});

const platformCurrency = { getCurrency: jest.fn(async () => 'EGP') } as unknown as PlatformCurrencyService;
