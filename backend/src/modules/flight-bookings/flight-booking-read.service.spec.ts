import mongoose, { Connection, HydratedDocument, Model, Types } from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { ProviderStatus } from '../../common/provider-status';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { UserRole } from '../auth/schemas/user.schema';
import { FlightClock } from '../flights/flight-clock';
import { FlightStatus } from '../flights/flight-status';
import { TripType } from '../flights/round-trip';
import { CabinType } from '../flights/cabin-type';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { FlightSeatAssignment, FlightSeatAssignmentSchema } from '../flights/schemas/flight-seat-assignment.schema';
import { FlightBookingStatus } from './flight-booking-status';
import { FlightBookingReadService } from './flight-booking-read.service';
import {
  FlightBooking,
  FlightBookingSchema,
} from './schemas/flight-booking.schema';

jest.setTimeout(180_000);

describe('FlightBookingReadService (FLT-25)', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let bookings: Model<FlightBooking>;
  let assignments: Model<FlightSeatAssignment>;
  let service: FlightBookingReadService;
  let now: Date;
  let airlineId: Types.ObjectId;
  const ownerId = new Types.ObjectId();
  const otherUserId = new Types.ObjectId();

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: 'wiredTiger' },
    });
    connection = await mongoose
      .createConnection(replSet.getUri(), {
        dbName: 'wayora-flight-booking-reads-test',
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
    assignments = connection.model(
      FlightSeatAssignment.name,
      FlightSeatAssignmentSchema,
    ) as unknown as Model<FlightSeatAssignment>;
    await Promise.all(
      [flights, airlines, bookings, assignments].map((model) => model.createCollection()),
    );
    await Promise.all([
      flights.createIndexes(),
      airlines.createIndexes(),
      bookings.createIndexes(),
      assignments.createIndexes(),
    ]);
  });

  beforeEach(async () => {
    await Promise.all([
      flights.deleteMany({}),
      airlines.deleteMany({}),
      bookings.deleteMany({}),
      assignments.deleteMany({}),
    ]);
    now = new Date('2040-01-01T00:00:00.000Z');
    const clock: FlightClock = { now: () => new Date(now) };
    service = new FlightBookingReadService(bookings, flights, airlines, clock, undefined, assignments);
    airlineId = (
      await airlines.create({
        name: 'Wayora Air',
        code: 'WA',
        logo: { assetId: 'logo', url: 'https://example.test/logo.png' },
        status: ProviderStatus.Active,
      })
    )._id;
  });

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  it('returns empty groups for a user with no bookings', async () => {
    await expect(service.listOwnBookings(actor(ownerId))).resolves.toEqual({
      upcoming: [],
      past: [],
      cancelled: [],
    });
  });

  it('detects only the caller’s upcoming confirmed flight segments', async () => {
    const future = await makeFlight('WA200', '2040-02-01T10:00:00.000Z', '2040-02-01T14:00:00.000Z');
    const past = await makeFlight('WA201', '2039-12-30T10:00:00.000Z', '2039-12-30T14:00:00.000Z');
    const futureReturn = await makeFlight('WA202', '2040-01-02T10:00:00.000Z', '2040-01-02T14:00:00.000Z');
    await makeBooking(ownerId, future, FlightBookingStatus.Confirmed);
    await makeBooking(ownerId, past, FlightBookingStatus.Cancelled);
    await makeBooking(otherUserId, future, FlightBookingStatus.Confirmed);
    await makeBooking(ownerId, past, FlightBookingStatus.Confirmed, futureReturn);

    await expect(service.hasUpcomingConfirmedBooking(ownerId.toString(), now)).resolves.toBe(true);
    await bookings.deleteMany({ userId: ownerId });
    await makeBooking(ownerId, past, FlightBookingStatus.Confirmed);
    await expect(service.hasUpcomingConfirmedBooking(ownerId.toString(), now)).resolves.toBe(false);
  });

  it('groups own bookings by persisted status and the arrival time of the final segment', async () => {
    const future = await makeFlight(
      'WA100',
      '2040-02-01T10:00:00.000Z',
      '2040-02-01T14:00:00.000Z',
    );
    const returnFlight = await makeFlight(
      'WA101',
      '2040-02-05T10:00:00.000Z',
      '2040-02-05T14:00:00.000Z',
    );
    const past = await makeFlight(
      'WA102',
      '2039-12-01T10:00:00.000Z',
      '2039-12-01T14:00:00.000Z',
    );
    const olderPast = await makeFlight(
      'WA104',
      '2039-11-29T10:00:00.000Z',
      '2039-11-29T14:00:00.000Z',
    );
    const cancelledFuture = await makeFlight(
      'WA103',
      '2040-03-01T10:00:00.000Z',
      '2040-03-01T14:00:00.000Z',
    );

    await makeBooking(ownerId, future, FlightBookingStatus.Confirmed);
    await makeBooking(ownerId, olderPast, FlightBookingStatus.Completed);
    await makeBooking(ownerId, past, FlightBookingStatus.Confirmed);
    await makeBooking(ownerId, cancelledFuture, FlightBookingStatus.Cancelled);
    await makeBooking(ownerId, future, FlightBookingStatus.Expired);
    await makeBooking(
      ownerId,
      past,
      FlightBookingStatus.Confirmed,
      returnFlight,
    );
    await makeBooking(otherUserId, future, FlightBookingStatus.Confirmed);

    const groups = await service.listOwnBookings(actor(ownerId));
    expect(groups.upcoming).toHaveLength(2);
    expect(groups.past).toHaveLength(2);
    expect(groups.cancelled).toHaveLength(2);
    expect(
      groups.upcoming.map((booking) => booking.segments[0].flight.flightNumber),
    ).toEqual(['WA102', 'WA100']);
    expect(
      groups.past.map((booking) => booking.segments[0].flight.flightNumber),
    ).toEqual(['WA102', 'WA104']);
    expect(
      groups.upcoming.every(
        (booking) => booking.status === FlightBookingStatus.Confirmed,
      ),
    ).toBe(true);
    expect(groups.past.map((booking) => booking.status).sort()).toEqual(
      [FlightBookingStatus.Completed, FlightBookingStatus.Confirmed].sort(),
    );
    expect(groups.cancelled.map((booking) => booking.status).sort()).toEqual(
      [FlightBookingStatus.Cancelled, FlightBookingStatus.Expired].sort(),
    );
    expect(
      groups.upcoming.some((booking) => booking.segments.length === 2),
    ).toBe(true);
    expect(
      groups.upcoming
        .flatMap((booking) => booking.passengers)
        .every((passenger) => passenger.firstName === 'Amira'),
    ).toBe(true);
    expect(
      groups.upcoming.find(
        (booking) => booking.segments[0].flight.flightNumber === 'WA100',
      ),
    ).toMatchObject({
      bookingReference: expect.stringMatching(/^[A-HJ-NP-Z2-9]{8}$/),
      segments: [
        {
          flight: {
            flightNumber: 'WA100',
            airline: { name: 'Wayora Air', code: 'WA' },
            departureAirport: 'CAI',
            arrivalAirport: 'LHR',
          },
          cabin: { type: CabinType.Economy },
        },
      ],
    });
    expect(JSON.stringify(groups)).not.toContain(ownerId.toString());
    expect(JSON.stringify(groups)).not.toContain(otherUserId.toString());
  });

  it('returns persisted details to the owner and both segments for a round trip', async () => {
    const outbound = await makeFlight(
      'WA200',
      '2040-02-01T10:00:00.000Z',
      '2040-02-01T14:00:00.000Z',
    );
    const inbound = await makeFlight(
      'WA201',
      '2040-02-05T10:00:00.000Z',
      '2040-02-05T14:00:00.000Z',
    );
    const stored = await makeBooking(
      ownerId,
      outbound,
      FlightBookingStatus.PendingPayment,
      inbound,
    );
    const [passenger] = stored.passengers;
    await assignments.create([
      { bookingId: stored._id, passengerId: passenger._id, flightId: outbound._id, cabinId: outbound.cabins[0]._id, seatId: '1A', assignedAt: now },
      { bookingId: stored._id, passengerId: passenger._id, flightId: inbound._id, cabinId: inbound.cabins[0]._id, seatId: '2C', assignedAt: now },
    ]);
    await bookings.updateOne(
      { _id: stored._id },
      {
        $push: {
          passengers: {
            firstName: 'Omar',
            lastName: 'Hassan',
            email: 'omar@example.test',
            extraBags: 0,
          },
        },
      },
    );

    const result = await service.getBooking(
      actor(ownerId),
      stored._id.toString(),
    );
    expect(result).toMatchObject({
      id: stored._id.toString(),
      bookingReference: expect.stringMatching(/^[A-HJ-NP-Z2-9]{8}$/),
          tripType: TripType.RoundTrip,
      status: FlightBookingStatus.PendingPayment,
      totalAmount: { value: 50000, currency: 'EGP' },
      seats: 1,
      segments: [
        {
          direction: 'outbound',
          flight: { flightNumber: 'WA200' },
          cabin: { type: CabinType.Economy },
        },
        {
          direction: 'return',
          flight: { flightNumber: 'WA201' },
          cabin: { type: CabinType.Economy },
        },
      ],
      passengers: [
        {
          firstName: 'Amira',
          lastName: 'Hassan',
          email: 'amira@example.test',
          extraBags: 1,
          seats: [{ direction: 'outbound', seatId: '1A' }, { direction: 'return', seatId: '2C' }],
        },
        {
          firstName: 'Omar',
          lastName: 'Hassan',
          email: 'omar@example.test',
          extraBags: 0,
        },
      ],
    });
  });

  it('assigns and persists a reference once for an older booking missing the FLT-23 field', async () => {
    const flight = await makeFlight(
      'WA250',
      '2040-02-01T10:00:00.000Z',
      '2040-02-01T14:00:00.000Z',
    );
    const booking = await makeBooking(
      ownerId,
      flight,
      FlightBookingStatus.Confirmed,
    );
    await bookings.updateOne(
      { _id: booking._id },
      { $unset: { bookingReference: 1 } },
    );

    const first = await service.getBooking(
      actor(ownerId),
      booking._id.toString(),
    );
    const second = await service.getBooking(
      actor(ownerId),
      booking._id.toString(),
    );
    expect(first.bookingReference).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
    expect(second.bookingReference).toBe(first.bookingReference);
    expect(
      (await bookings.findById(booking._id).lean<FlightBooking>())?.bookingReference,
    ).toBe(first.bookingReference);
  });

  it('does not disclose another user’s booking and rejects malformed or missing IDs', async () => {
    const flight = await makeFlight(
      'WA300',
      '2040-02-01T10:00:00.000Z',
      '2040-02-01T14:00:00.000Z',
    );
    const booking = await makeBooking(
      ownerId,
      flight,
      FlightBookingStatus.Confirmed,
    );
    await expect(
      service.getBooking(actor(otherUserId), booking._id.toString()),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.getBooking(actor(ownerId), 'not-an-id'),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.getBooking(actor(ownerId), new Types.ObjectId().toString()),
    ).rejects.toMatchObject({ status: 404 });
  });

  it('allows an administrator to inspect a booking while list scope remains owner-based', async () => {
    const flight = await makeFlight(
      'WA400',
      '2040-02-01T10:00:00.000Z',
      '2040-02-01T14:00:00.000Z',
    );
    const booking = await makeBooking(
      ownerId,
      flight,
      FlightBookingStatus.Confirmed,
    );
    const result = await service.getBooking(
      actor(otherUserId, UserRole.Administrator),
      booking._id.toString(),
    );
    expect(result.id).toBe(booking._id.toString());
    expect(await service.listOwnBookings(actor(otherUserId))).toEqual({
      upcoming: [],
      past: [],
      cancelled: [],
    });
  });

  async function makeFlight(
    flightNumber: string,
    departure: string,
    arrival: string,
  ): Promise<HydratedDocument<Flight>> {
    return flights.create({
      flightNumber,
      airlineId,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: new Date(departure),
      arrivalTime: new Date(arrival),
      departureLocalDate: departure.slice(0, 10),
      status: FlightStatus.Scheduled,
      cabins: [
        {
          type: CabinType.Economy,
          totalSeats: 10,
          price: 50000,
          currency: 'EGP',
          freeBaggageAllowance: 1,
          maxBaggageWeightKg: 23,
          bookedSeats: 0,
          heldSeats: 0,
        },
      ],
    });
  }

  async function makeBooking(
    userId: Types.ObjectId,
    flight: Flight & { _id: Types.ObjectId },
    status: FlightBookingStatus,
    returnFlight?: Flight & { _id: Types.ObjectId },
  ): Promise<HydratedDocument<FlightBooking>> {
    return bookings.create({
      userId,
      flightId: flight._id,
      cabinId: flight.cabins[0]._id,
      ...(returnFlight
        ? {
            tripType: TripType.RoundTrip,
            returnFlightId: returnFlight._id,
            returnCabinId: returnFlight.cabins[0]._id,
          }
        : {}),
      seats: 1,
      passengers: [
        {
          firstName: 'Amira',
          lastName: 'Hassan',
          email: 'amira@example.test',
          extraBags: 1,
        },
      ],
      status,
      totalAmount: { value: 50000, currency: 'EGP' },
      holdExpiresAt:
        status === FlightBookingStatus.PendingPayment
          ? new Date(now.getTime() + 10 * 60_000)
          : null,
    });
  }
});

function actor(id: Types.ObjectId, role = UserRole.RegisteredUser) {
  return {
    id: id.toString(),
    role,
    name: 'Test User',
    email: 'test@example.test',
    mustChangePassword: false,
  };
}
