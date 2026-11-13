import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { loadReferenceDatasets, seedReferenceData } from '../../database/seeds/reference-data.seeder';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { AirportReferenceService } from './airport-reference.service';
import { CabinType } from './cabin-type';
import { FlightCancellationPolicyService } from './flight-cancellation-policy.service';
import type { FlightClock } from './flight-clock';
import { FlightDetailsService } from './flight-details.service';
import { FlightStatus } from './flight-status';
import { Flight, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

// FLT-19 (#159) makes booking passengers required; ignored by the current minimal booking schema.
const WITH_PASSENGER: Record<string, unknown> = {
  passengers: [{ firstName: 'Test', lastName: 'Passenger', email: 'passenger@example.com', extraBags: 0 }],
};

/** Fixed clock, before every flight in this suite (and in New York/London summer time). */
const NOW = new Date('2030-06-01T00:00:00.000Z');

describe('FlightDetailsService (FLT-17)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let bookings: Model<FlightBooking>;
  let cities: Model<City>;
  let service: FlightDetailsService;
  let egyptAir: Types.ObjectId;
  let currentTime = NOW;
  const clock: FlightClock = { now: () => currentTime };
  const currency = { getCurrency: jest.fn(async () => 'EGP') };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-flight-details-test' }).asPromise();
    const airports = connection.model(Airport.name, AirportSchema) as unknown as Model<Airport>;
    cities = connection.model(City.name, CitySchema) as unknown as Model<City>;
    const countries = connection.model(Country.name, CountrySchema) as unknown as Model<Country>;
    const attractions = connection.model(Attraction.name, AttractionSchema) as unknown as Model<Attraction>;
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    bookings = connection.model(FlightBooking.name, FlightBookingSchema) as unknown as Model<FlightBooking>;
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());
    const airportService = new AirportReferenceService(airports, cities, countries);
    service = new FlightDetailsService(
      airportService,
      new FlightCancellationPolicyService(airportService, flights, airlines),
      currency as unknown as PlatformCurrencyService,
      flights,
      clock,
    );
  });

  beforeEach(async () => {
    await Promise.all([flights.deleteMany({}), airlines.deleteMany({}), bookings.deleteMany({})]);
    await cities.updateOne({ city_id: 'cairo' }, { $set: { name: 'Cairo' } });
    currentTime = NOW;
    egyptAir = await airline('MS');
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function airline(code: string, status: ProviderStatus | null = ProviderStatus.Active, withPolicy = true): Promise<Types.ObjectId> {
    const created = await airlines.create({
      name: `${code} Air`, code, logo: { assetId: 'a', url: `http://x/${code}.png` },
      ...(status ? { status } : {}),
      cancellationPolicy: withPolicy
        ? { version: 2, updatedAt: new Date('2030-01-01T00:00:00.000Z'), tiers: [{ daysBeforeDeparture: 7, refundPercentage: 50 }, { daysBeforeDeparture: 30, refundPercentage: 100 }] }
        : null,
    });
    if (!status) await airlines.collection.updateOne({ _id: created._id }, { $unset: { status: '' } });
    return created._id;
  }

  type CabinSpec = { type: CabinType; totalSeats?: number; bookedSeats?: number; heldSeats?: number; price?: number };
  async function flight(options: {
    from?: string; to?: string; departure?: string; arrival?: string; status?: FlightStatus;
    airlineId?: Types.ObjectId; cabins?: CabinSpec[];
  } = {}) {
    const departureTime = new Date(options.departure ?? '2030-12-05T10:00:00.000Z');
    return flights.create({
      flightNumber: 'MS777',
      airlineId: options.airlineId ?? egyptAir,
      departureAirport: options.from ?? 'CAI',
      arrivalAirport: options.to ?? 'LHR',
      departureTime,
      arrivalTime: new Date(options.arrival ?? '2030-12-05T15:15:00.000Z'),
      departureLocalDate: departureTime.toISOString().slice(0, 10),
      status: options.status ?? FlightStatus.Scheduled,
      cabins: (options.cabins ?? [{ type: CabinType.Economy }]).map((cabin) => ({
        type: cabin.type,
        totalSeats: cabin.totalSeats ?? 10,
        bookedSeats: cabin.bookedSeats ?? 0,
        heldSeats: cabin.heldSeats ?? 0,
        price: cabin.price ?? 45050,
        currency: 'EGP',
        freeBaggageAllowance: cabin.type === CabinType.Business ? 2 : 1,
        maxBaggageWeightKg: cabin.type === CabinType.Business ? 32 : 23,
      })),
    });
  }

  it('returns every required field for a public flight', async () => {
    const created = await flight({ cabins: [{ type: CabinType.Business, totalSeats: 4, price: 90000 }, { type: CabinType.Economy, totalSeats: 120 }] });

    await expect(service.getPublicFlight(created.id)).resolves.toEqual({
      flightId: created.id,
      flightNumber: 'MS777',
      airline: { id: egyptAir.toString(), name: 'MS Air', code: 'MS', logoUrl: 'http://x/MS.png' },
      departure: {
        airport: { iataCode: 'CAI', name: 'Cairo International Airport', city: { id: 'cairo', name: 'Cairo' }, country: { code: 'EG', name: 'Egypt' } },
        time: '2030-12-05T10:00:00.000Z',
        localTime: '2030-12-05T12:00',
        timeZone: 'Africa/Cairo',
        utcOffset: '+02:00',
      },
      arrival: {
        airport: { iataCode: 'LHR', name: 'Heathrow Airport', city: { id: 'london', name: 'London' }, country: { code: 'GB', name: 'United Kingdom' } },
        time: '2030-12-05T15:15:00.000Z',
        localTime: '2030-12-05T15:15',
        timeZone: 'Europe/London',
        utcOffset: '+00:00',
      },
      durationMinutes: 315,
      cabins: [
        { cabinId: created.cabins[1]._id.toString(), type: CabinType.Economy, price: 45050, currency: 'EGP', availableSeats: 120, soldOut: false, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
        { cabinId: created.cabins[0]._id.toString(), type: CabinType.Business, price: 90000, currency: 'EGP', availableSeats: 4, soldOut: false, freeBaggageAllowance: 2, maxBaggageWeightKg: 32 },
      ],
      cancellationPolicy: {
        airlineId: egyptAir.toString(),
        configured: true,
        version: 2,
        tiers: [{ daysBeforeDeparture: 7, refundPercentage: 50 }, { daysBeforeDeparture: 30, refundPercentage: 100 }],
        updatedAt: '2030-01-01T00:00:00.000Z',
      },
    });
  });

  it('reads airport, city and country names from the reference data (nothing hardcoded)', async () => {
    const created = await flight();
    await cities.updateOne({ city_id: 'cairo' }, { $set: { name: 'Cairo (renamed in reference data)' } });

    const details = await service.getPublicFlight(created.id);

    expect(details.departure.airport.city).toEqual({ id: 'cairo', name: 'Cairo (renamed in reference data)' });
  });

  describe('local times and duration', () => {
    it('applies daylight saving time per airport and instant (New York and London, summer vs winter)', async () => {
      const summer = await flight({ from: 'JFK', to: 'LHR', departure: '2030-07-15T23:00:00.000Z', arrival: '2030-07-16T06:00:00.000Z' });
      const winter = await flight({ from: 'JFK', to: 'LHR', departure: '2030-12-05T23:00:00.000Z', arrival: '2030-12-06T06:00:00.000Z' });

      const july = await service.getPublicFlight(summer.id);
      const december = await service.getPublicFlight(winter.id);

      expect(july.departure).toMatchObject({ localTime: '2030-07-15T19:00', timeZone: 'America/New_York', utcOffset: '-04:00' });
      expect(july.arrival).toMatchObject({ localTime: '2030-07-16T07:00', timeZone: 'Europe/London', utcOffset: '+01:00' });
      expect(december.departure).toMatchObject({ localTime: '2030-12-05T18:00', utcOffset: '-05:00' });
      expect(december.arrival).toMatchObject({ localTime: '2030-12-06T06:00', utcOffset: '+00:00' });
      expect([july.durationMinutes, december.durationMinutes]).toEqual([420, 420]);
    });

    it('calculates the duration in UTC even when the local arrival clock is earlier than the local departure', async () => {
      // HND 10:00 local (01:00Z) -> JFK 08:30 local the same date (13:30Z): 12.5 hours, not -1.5.
      const created = await flight({ from: 'HND', to: 'JFK', departure: '2030-12-05T01:00:00.000Z', arrival: '2030-12-05T13:30:00.000Z' });

      const details = await service.getPublicFlight(created.id);

      expect(details.departure.localTime).toBe('2030-12-05T10:00');
      expect(details.arrival.localTime).toBe('2030-12-05T08:30');
      expect(details.durationMinutes).toBe(750);
    });
  });

  describe('cabins and seats', () => {
    it('subtracts booked seats and active holds, ignoring expired holds not yet released', async () => {
      const created = await flight({ cabins: [{ type: CabinType.Economy, totalSeats: 10, bookedSeats: 3, heldSeats: 4 }] });
      const hold = (seats: number, holdExpiresAt: Date) => bookings.create({
        userId: new Types.ObjectId(), flightId: created._id, cabinId: created.cabins[0]._id, seats,
        passengers: [{ firstName: 'Test', lastName: 'Passenger', email: 'passenger@example.com', extraBags: 0 }],
        status: FlightBookingStatus.PendingPayment, totalAmount: { value: 45050 * seats, currency: 'EGP' }, holdExpiresAt,
        status: FlightBookingStatus.PendingPayment, totalAmount: { value: 45050 * seats, currency: 'EGP' }, holdExpiresAt, ...WITH_PASSENGER,
      });
      await hold(1, new Date(NOW.getTime() - 1)); // expired, still counted in heldSeats
      await hold(3, new Date(NOW.getTime() + 5 * 60_000)); // active

      const [cabin] = (await service.getPublicFlight(created.id)).cabins;

      expect(cabin.availableSeats).toBe(4); // 10 - 3 booked - 3 active held
    });

    it('lists sold-out cabins with soldOut: true and 0 seats', async () => {
      const created = await flight({
        cabins: [{ type: CabinType.Economy, totalSeats: 5, bookedSeats: 5 }, { type: CabinType.First, totalSeats: 2, heldSeats: 1 }],
      });

      const { cabins } = await service.getPublicFlight(created.id);

      expect(cabins.map((cabin) => [cabin.type, cabin.availableSeats, cabin.soldOut])).toEqual([
        [CabinType.Economy, 0, true],
        [CabinType.First, 1, false],
      ]);
    });

    it('still opens a fully sold-out flight, which remains publicly visible', async () => {
      const created = await flight({ cabins: [{ type: CabinType.Economy, totalSeats: 2, bookedSeats: 2 }] });
      await expect(service.getPublicFlight(created.id)).resolves.toMatchObject({ cabins: [{ availableSeats: 0, soldOut: true }] });
    });
  });

  describe('cancellation policy', () => {
    it('returns an unconfigured policy (0% refunds) when the airline has none', async () => {
      const created = await flight({ airlineId: await airline('EK', ProviderStatus.Active, false) });
      await expect(service.getPublicFlight(created.id).then((details) => details.cancellationPolicy))
        .resolves.toMatchObject({ configured: false, version: 0, tiers: [] });
    });
  });

  describe('visibility', () => {
    it.each([
      ['Cancelled', () => flight({ status: FlightStatus.Cancelled })],
      ['Departed', () => flight({ status: FlightStatus.Departed })],
      ['of a deactivated airline', async () => flight({ airlineId: await airline('ZZ', ProviderStatus.Deactivated) })],
    ])('returns 404 for a %s flight', async (_label, create) => {
      const created = await create();
      await expect(service.getPublicFlight(created.id)).rejects.toThrow(new NotFoundException('Flight not found'));
    });

    it('returns 404 once the departure time is reached, even before the departure job runs', async () => {
      const created = await flight();
      currentTime = new Date('2030-12-05T09:59:59.999Z');
      await expect(service.getPublicFlight(created.id)).resolves.toMatchObject({ flightId: created.id });
      currentTime = new Date('2030-12-05T10:00:00.000Z');
      await expect(service.getPublicFlight(created.id)).rejects.toThrow(new NotFoundException('Flight not found'));
    });

    it('returns the same 404 for an unknown or malformed ID', async () => {
      await expect(service.getPublicFlight(new Types.ObjectId().toString())).rejects.toThrow(new NotFoundException('Flight not found'));
      await expect(service.getPublicFlight('not-an-id')).rejects.toThrow(new NotFoundException('Flight not found'));
    });

    it('shows flights of legacy airlines without a status (treated as active)', async () => {
      const created = await flight({ airlineId: await airline('BA', null) });
      await expect(service.getPublicFlight(created.id)).resolves.toMatchObject({ airline: { code: 'BA' } });
    });
  });

  it('never exposes booking or passenger data', async () => {
    const created = await flight({ cabins: [{ type: CabinType.Economy, bookedSeats: 2, heldSeats: 1 }] });
    const userId = new Types.ObjectId();
    const booking = await bookings.create({
      userId, flightId: created._id, cabinId: created.cabins[0]._id, seats: 1, status: FlightBookingStatus.Confirmed,
      passengers: [{ firstName: 'Test', lastName: 'Passenger', email: 'passenger@example.com', extraBags: 0 }],
      totalAmount: { value: 45050, currency: 'EGP' },
      totalAmount: { value: 45050, currency: 'EGP' }, ...WITH_PASSENGER,
    });

    const json = JSON.stringify(await service.getPublicFlight(created.id));

    expect(json).not.toContain(userId.toString());
    expect(json).not.toContain(booking.id);
    for (const key of ['userId', 'bookedSeats', 'heldSeats', 'totalSeats', 'passengers', 'expiredHolds', 'status']) {
      expect(json).not.toContain(`"${key}"`);
    }
  });

  it('fails closed when a stored cabin currency differs from the platform currency', async () => {
    const created = await flight();
    currency.getCurrency.mockResolvedValueOnce('USD');
    await expect(service.getPublicFlight(created.id)).rejects.toThrow(ServiceUnavailableException);
  });
});
