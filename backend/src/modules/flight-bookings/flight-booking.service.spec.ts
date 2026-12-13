import mongoose, { Connection, HydratedDocument, Model, Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { FlightClock } from '../flights/flight-clock';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { FlightStatus } from '../flights/flight-status';
import { CabinType } from '../flights/cabin-type';
import { TripType } from '../flights/round-trip';
import { FlightBookingStatus } from './flight-booking-status';
import { FlightBookingService } from './flight-booking.service';
import { bookingReferences } from './booking-reference';
import { FlightSeatHoldService } from './flight-seat-hold.service';
import {
  FlightBooking,
  FlightBookingSchema,
} from './schemas/flight-booking.schema';
import { CreateFlightBookingDto } from './dto/create-flight-booking.dto';

jest.setTimeout(180_000);

describe('FlightBookingService (FLT-22)', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let bookings: Model<FlightBooking>;
  let now: Date;
  let clock: FlightClock;
  let service: FlightBookingService;
  let holds: FlightSeatHoldService;
  let airlineId: Types.ObjectId;

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    connection = await mongoose
      .createConnection(replSet.getUri(), {
        dbName: 'wayora-flight-holds-test',
      })
      .asPromise();
    flights = connection.model(
      Flight.name,
      FlightSchema,
    ) as unknown as Model<Flight>;
    airlines = connection.model(
      Airline.name,
      AirlineSchema,
    ) as unknown as Model<Airline>;
    bookings = connection.model(
      FlightBooking.name,
      FlightBookingSchema,
    ) as unknown as Model<FlightBooking>;
    await Promise.all(
      [flights, airlines, bookings].map((model) => model.createCollection()),
    );
    await Promise.all([
      flights.createIndexes(),
      airlines.createIndexes(),
      bookings.createIndexes(),
    ]);
  });

  beforeEach(async () => {
    await Promise.all([
      flights.deleteMany({}),
      airlines.deleteMany({}),
      bookings.deleteMany({}),
    ]);
    now = new Date('2040-01-01T10:00:00.000Z');
    clock = { now: () => new Date(now) };
    airlineId = (
      await airlines.create({
        name: 'Wayora Air',
        code: 'WA',
        logo: { assetId: 'logo', url: 'https://example.test/logo.png' },
        status: ProviderStatus.Active,
      })
    )._id;
    const currency = {
      getCurrency: async () => 'EGP',
    } as unknown as PlatformCurrencyService;
    const inventory = new FlightInventoryService(flights, clock);
    holds = new FlightSeatHoldService(inventory, bookings, clock);
    service = new FlightBookingService(
      inventory,
      currency,
      holds,
      bookings,
      flights,
      airlines,
      clock,
    );
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  it('creates one pending booking and returns it for concurrent and later retries', async () => {
    const flight = await makeFlight('WA100', 2);
    const request = input(flight);
    const owner = new Types.ObjectId().toString();
    const [first, concurrentRetry] = await Promise.all([
      service.create(owner, request, 'checkout-attempt-1'),
      service.create(owner, request, 'checkout-attempt-1'),
    ]);
    const replay = await service.create(owner, request, 'checkout-attempt-1');
    expect(concurrentRetry.id).toBe(first.id);
    expect(replay.id).toBe(first.id);
    expect(concurrentRetry.bookingReference).toBe(first.bookingReference);
    expect(replay.bookingReference).toBe(first.bookingReference);
    expect(first.status).toBe(FlightBookingStatus.PendingPayment);
    expect(first.bookingReference).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(first.holdExpiresAt).toBe(
      new Date(now.getTime() + 10 * 60_000).toISOString(),
    );
    expect(
      (await flights.findById(flight._id).lean<Flight>())!.cabins[0].heldSeats,
    ).toBe(1);
    expect(await bookings.countDocuments()).toBe(1);
  });

  it('accepts an available flight and creates a pending booking with a seat hold', async () => {
    const flight = await makeFlight('WA111', 2);

    const created = await service.create(
      new Types.ObjectId().toString(),
      input(flight),
      'available-flight',
    );

    expect(created.status).toBe(FlightBookingStatus.PendingPayment);
    expect(await bookings.countDocuments()).toBe(1);
    expect(
      (await flights.findById(flight._id).lean())!.cabins[0],
    ).toMatchObject({ totalSeats: 2, bookedSeats: 0, heldSeats: 1 });
  });

  it('recognizes historical bookings in every lifecycle state for FLT-05 route guards', async () => {
    const flight = await makeFlight('WA110', 2);
    expect(await holds.hasAnyBooking(flight.id)).toBe(false);
    const created = await service.create(new Types.ObjectId().toString(), input(flight), 'route-edit-history');
    expect(await holds.hasAnyBooking(flight.id)).toBe(true);
    await bookings.updateOne({ _id: new Types.ObjectId(created.id) }, { $set: { status: FlightBookingStatus.Expired } });
    expect(await holds.hasAnyBooking(flight.id)).toBe(true);
  });

  it('rejects a sold-out Economy cabin without creating a booking or holding seats', async () => {
    const flight = await makeFlight('WA112', 1);
    await flights.updateOne(
      { _id: flight._id },
      { $set: { 'cabins.0.bookedSeats': 1 } },
    );

    await expect(
      service.create(
        new Types.ObjectId().toString(),
        input(flight),
        'sold-out-economy',
      ),
    ).rejects.toThrow('Not enough seats are available in this cabin');

    expect(
      (await flights.findById(flight._id).lean())!.cabins[0],
    ).toMatchObject({ totalSeats: 1, bookedSeats: 1, heldSeats: 0 });
    expect(await bookings.countDocuments()).toBe(0);
  });

  it('gives every new booking a unique booking reference, also on retries (FLT-29)', async () => {
    const flight = await makeFlight('WA101', 3);
    const owner = new Types.ObjectId().toString();
    const first = await service.create(owner, input(flight), 'reference-1');
    const replay = await service.create(owner, input(flight), 'reference-1');
    const second = await service.create(owner, input(flight), 'reference-2');
    expect(first.bookingReference).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(replay.bookingReference).toBe(first.bookingReference);
    expect(second.bookingReference).not.toBe(first.bookingReference);
    expect((await bookings.findById(first.id).lean<FlightBooking>())!.bookingReference).toBe(first.bookingReference);
  });

  it('retries with a new booking reference when the generated one already exists (FLT-29)', async () => {
    const flight = await makeFlight('WA102', 2);
    const owner = new Types.ObjectId().toString();
    const taken = await service.create(owner, input(flight), 'reference-taken');
    const generate = bookingReferences.next;
    const queue = [taken.bookingReference!, 'ZZZZ2222'];
    bookingReferences.next = () => queue.shift() ?? generate();
    try {
      const created = await service.create(owner, input(flight), 'reference-retry');
      expect(created.bookingReference).toBe('ZZZZ2222');
      expect((await flights.findById(input(flight).flightId).lean<Flight>())!.cabins[0].heldSeats).toBe(2);
    } finally {
      bookingReferences.next = generate;
    }
  });

  it('rejects incomplete round-trip segment data without writing a hold', async () => {
    const flight = await makeFlight('WA108', 2);
    await expect(
      service.create(
        new Types.ObjectId().toString(),
        {
          ...input(flight),
          tripType: TripType.RoundTrip,
          returnFlightId: new Types.ObjectId().toString(),
        },
        'incomplete-round-trip',
      ),
    ).rejects.toThrow(
      'Round-trip bookings require both returnFlightId and returnCabinId',
    );
    expect(
      (await flights.findById(flight._id).lean<Flight>())!.cabins[0].heldSeats,
    ).toBe(0);
    expect(await bookings.countDocuments()).toBe(0);
  });

  it('releases expired capacity before accepting a new booking even before the cron runs', async () => {
    const flight = await makeFlight('WA109', 1);
    const owner = new Types.ObjectId().toString();
    await service.create(owner, input(flight), 'first-expiring-hold');
    now = new Date(now.getTime() + 10 * 60_000);
    const second = await service.create(
      new Types.ObjectId().toString(),
      input(flight),
      'replacement-hold',
    );
    expect(second.status).toBe(FlightBookingStatus.PendingPayment);
    expect(
      (await flights.findById(flight._id).lean<Flight>())!.cabins[0].heldSeats,
    ).toBe(1);
    expect(
      await bookings.countDocuments({ status: FlightBookingStatus.Expired }),
    ).toBe(1);
  });

  it('rejects reusing an idempotency key for different booking data', async () => {
    const flight = await makeFlight('WA101', 4);
    const owner = new Types.ObjectId().toString();
    await service.create(owner, input(flight), 'same-key');
    await expect(
      service.create(
        owner,
        { ...input(flight), passengers: [passenger(), passenger()] },
        'same-key',
      ),
    ).rejects.toThrow(
      'This Idempotency-Key was already used for a different booking request',
    );
    expect(
      (await flights.findById(flight._id).lean<Flight>())!.cabins[0].heldSeats,
    ).toBe(1);
    expect(await bookings.countDocuments()).toBe(1);
  });

  it('requires a printable bounded idempotency key', async () => {
    const flight = await makeFlight('WA110', 2);
    const owner = new Types.ObjectId().toString();
    await expect(
      service.create(owner, input(flight), 'bad\nkey'),
    ).rejects.toThrow('A valid Idempotency-Key header is required');
    await expect(
      service.create(owner, input(flight), 'x'.repeat(129)),
    ).rejects.toThrow('A valid Idempotency-Key header is required');
    expect(
      (await flights.findById(flight._id).lean<Flight>())!.cabins[0].heldSeats,
    ).toBe(0);
  });

  it('prevents concurrent requests from overbooking a cabin', async () => {
    const flight = await makeFlight('WA102', 1);
    const request = input(flight);
    const results = await Promise.allSettled([
      service.create(new Types.ObjectId().toString(), request, 'concurrent-a'),
      service.create(new Types.ObjectId().toString(), request, 'concurrent-b'),
    ]);
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(
      (await flights.findById(flight._id).lean<Flight>())!.cabins[0].heldSeats,
    ).toBe(1);
    expect(
      await bookings.countDocuments({
        status: FlightBookingStatus.PendingPayment,
      }),
    ).toBe(1);
  });

  it('rolls back the outbound hold when the return cabin has insufficient seats', async () => {
    const outbound = await makeFlight('WA103', 3);
    const inbound = await makeFlight('WA104', 1, '2040-01-02T10:00:00.000Z');
    await flights.updateOne(
      { _id: inbound._id },
      { $set: { 'cabins.0.heldSeats': 1 } },
    );
    await expect(
      service.create(
        new Types.ObjectId().toString(),
        {
          ...input(outbound),
          tripType: TripType.RoundTrip,
          returnFlightId: inbound._id.toString(),
          returnCabinId: inbound.cabins[0]._id.toString(),
        },
        'round-trip-fail',
      ),
    ).rejects.toThrow('Not enough seats are available in this cabin');
    expect(
      (await flights.findById(outbound._id).lean<Flight>())!.cabins[0].heldSeats,
    ).toBe(0);
    expect(await bookings.countDocuments()).toBe(0);
  });

  it('holds both segments in one booking and releases both when the hold expires', async () => {
    const outbound = await makeFlight('WA105', 3);
    const inbound = await makeFlight('WA106', 3, '2040-01-02T10:00:00.000Z');
    const owner = new Types.ObjectId().toString();
    const booking = await service.create(
      owner,
      {
        ...input(outbound),
        tripType: TripType.RoundTrip,
        returnFlightId: inbound._id.toString(),
        returnCabinId: inbound.cabins[0]._id.toString(),
      },
      'round-trip-ok',
    );
    expect(booking.tripType).toBe(TripType.RoundTrip);
    expect(await bookings.countDocuments()).toBe(1);
    now = new Date(now.getTime() + 10 * 60_000);
    expect(await holds.expireDueHolds()).toBe(1);
    expect(await bookings.findById(booking.id).lean<FlightBooking>()).toMatchObject({
      status: FlightBookingStatus.Expired,
    });
    expect(
      (await flights.findById(outbound._id).lean<Flight>())!.cabins[0].heldSeats,
    ).toBe(0);
    expect(
      (await flights.findById(inbound._id).lean<Flight>())!.cabins[0].heldSeats,
    ).toBe(0);
  });

  it('rejects a cancelled or unavailable flight before reserving inventory', async () => {
    const flight = await makeFlight('WA107', 3);
    await flights.updateOne(
      { _id: flight._id },
      { $set: { status: 'Cancelled' } },
    );
    await expect(
      service.create(
        new Types.ObjectId().toString(),
        input(flight),
        'cancelled-flight',
      ),
    ).rejects.toThrow('This flight is Cancelled and cannot be booked');
    expect(
      (await flights.findById(flight._id).lean<Flight>())!.cabins[0].heldSeats,
    ).toBe(0);
  });

  it('leaves an existing confirmed booking unchanged when a sold-out booking is rejected', async () => {
    const flight = await makeFlight('WA113', 1);
    const owner = new Types.ObjectId().toString();
    const existing = await service.create(
      owner,
      input(flight),
      'existing-confirmed-booking',
    );
    await bookings.updateOne(
      { _id: new Types.ObjectId(existing.id) },
      { $set: { status: FlightBookingStatus.Confirmed } },
    );
    await flights.updateOne(
      { _id: flight._id },
      { $set: { 'cabins.0.bookedSeats': 1, 'cabins.0.heldSeats': 0 } },
    );
    const confirmedBefore = await bookings.findById(existing.id).lean();

    await expect(
      service.create(
        new Types.ObjectId().toString(),
        input(flight),
        'rejected-after-confirmation',
      ),
    ).rejects.toThrow('Not enough seats are available in this cabin');

    expect(await bookings.findById(existing.id).lean()).toEqual(confirmedBefore);
    expect(
      await bookings.countDocuments({ status: FlightBookingStatus.Confirmed }),
    ).toBe(1);
    expect(
      (await flights.findById(flight._id).lean())!.cabins[0],
    ).toMatchObject({ totalSeats: 1, bookedSeats: 1, heldSeats: 0 });
  });

  async function makeFlight(
    flightNumber: string,
    totalSeats: number,
    departure = '2040-01-01T12:00:00.000Z',
  ): Promise<HydratedDocument<Flight>> {
    return flights.create({
      flightNumber,
      airlineId,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: new Date(departure),
      arrivalTime: new Date(new Date(departure).getTime() + 4 * 60 * 60_000),
      departureLocalDate: '2040-01-01',
      status: FlightStatus.Scheduled,
      cabins: [
        {
          type: CabinType.Economy,
          totalSeats,
          price: 50_000,
          currency: 'EGP',
          freeBaggageAllowance: 1,
          maxBaggageWeightKg: 23,
          bookedSeats: 0,
          heldSeats: 0,
        },
      ],
    });
  }

  function input(flight: HydratedDocument<Flight>): CreateFlightBookingDto {
    return {
      flightId: flight._id.toString(),
      cabinId: flight.cabins[0]._id.toString(),
      passengers: [passenger()],
    };
  }

  function passenger() {
    return {
      firstName: 'Amira',
      lastName: 'Hassan',
      email: 'amira@example.test',
      dateOfBirth: '1990-01-01',
      passportOrIdNumber: 'A12345678',
      extraBags: 0,
      extraBagWeightsKg: [],
    };
  }
});
