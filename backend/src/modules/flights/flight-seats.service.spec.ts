import { ConflictException, NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { AirportReferenceService } from './airport-reference.service';
import { CabinType } from './cabin-type';
import { FlightCabinsService } from './flight-cabins.service';
import type { FlightClock } from './flight-clock';
import { FlightSeatsService } from './flight-seats.service';
import { FlightStatus } from './flight-status';
import { FlightsService } from './flights.service';
import { Flight, FlightDocument, FlightSchema } from './schemas/flight.schema';
import { FlightSeatAssignment, FlightSeatAssignmentSchema } from './schemas/flight-seat-assignment.schema';

jest.setTimeout(120_000);

// Booking passengers are required (FLT-19).
const WITH_PASSENGER: Record<string, unknown> = {
  passengers: [{ firstName: 'Test', lastName: 'Passenger', email: 'passenger@example.com', extraBags: 0 }],
};

const NOW = new Date('2030-12-01T10:00:00.000Z');

describe('Flight seats (FLT-28)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let airlines: Model<Airline>;
  let users: Model<User>;
  let bookings: Model<FlightBooking>;
  let assignments: Model<FlightSeatAssignment>;
  let seats: FlightSeatsService;
  let cabinsService: FlightCabinsService;
  let egyptAir: Types.ObjectId;
  let moderator: AuthenticatedUser;
  let currentTime = NOW;
  const clock: FlightClock = { now: () => currentTime };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-seats-test' }).asPromise();
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    bookings = connection.model(FlightBooking.name, FlightBookingSchema) as unknown as Model<FlightBooking>;
    assignments = connection.model(FlightSeatAssignment.name, FlightSeatAssignmentSchema) as unknown as Model<FlightSeatAssignment>;
    await assignments.createIndexes();
    seats = new FlightSeatsService(flights, assignments, clock);
    const flightsService = new FlightsService({} as AirportReferenceService, flights, users, airlines, clock);
    const currency = { getCurrency: async () => 'EGP' } as unknown as PlatformCurrencyService;
    cabinsService = new FlightCabinsService(flightsService, currency, flights, undefined, clock, seats);
  });

  beforeEach(async () => {
    await Promise.all([flights, airlines, users, bookings, assignments].map((model) => (model as Model<unknown>).deleteMany({})));
    currentTime = NOW;
    egyptAir = (await airlines.create({ name: 'EgyptAir', code: 'MS', status: ProviderStatus.Active, logo: { assetId: 'a', url: 'http://x/ms.png' } }))._id;
    const user = await users.create({
      name: 'Mod', email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash', role: UserRole.AirlineModerator,
      termsAndPrivacyConsent: true, assignedProviderId: egyptAir,
    });
    moderator = { id: user.id, name: user.name, email: user.email, role: UserRole.AirlineModerator, mustChangePassword: false };
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function flight(overrides: Partial<Flight> = {}) {
    return flights.create({
      flightNumber: 'MS777', airlineId: egyptAir, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-05T10:00:00.000Z'), arrivalTime: new Date('2030-12-05T15:00:00.000Z'),
      departureLocalDate: '2030-12-05', status: FlightStatus.Scheduled,
      cabins: [
        { type: CabinType.Economy, totalSeats: 8, bookedSeats: 3, heldSeats: 2, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
        { type: CabinType.Business, totalSeats: 4, bookedSeats: 0, heldSeats: 0, price: 90000, currency: 'EGP', freeBaggageAllowance: 2, maxBaggageWeightKg: 32 },
      ],
      ...overrides,
    });
  }

  /** A booking holding `seatIds` in the flight's first (Economy) cabin, one passenger per seat. */
  async function holding(target: FlightDocument, seatIds: string[], status: FlightBookingStatus, holdExpiresAt: Date | null = null) {
    const cabinId = target.cabins[0]._id;
    const userId = new Types.ObjectId();
    const booking = await bookings.create({
      userId, flightId: target._id, cabinId, seats: seatIds.length, status,
      totalAmount: { value: 45050 * seatIds.length, currency: 'EGP' }, holdExpiresAt, ...WITH_PASSENGER,
    });
    await assignments.insertMany(seatIds.map((seatId) => ({
      flightId: target._id, cabinId, seatId, bookingId: booking._id, passengerId: new Types.ObjectId(), assignedAt: NOW,
    })));
    return { booking, userId };
  }

  const available = (map: Awaited<ReturnType<FlightSeatsService['getSeatMap']>>, cabinIndex = 0) =>
    Object.fromEntries(map.cabins[cabinIndex].seats.map((seat) => [seat.seatId, seat.available]));

  describe('seat map', () => {
    it('lists every seat per cabin in category order with the generated layout', async () => {
      const target = await flight();

      const map = await seats.getSeatMap(target.id);

      expect(map.flightId).toBe(target.id);
      expect(map.cabins.map((cabin) => [cabin.type, cabin.seatLetters.join(''), cabin.rows, cabin.seats.length])).toEqual([
        [CabinType.Economy, 'ABCDEF', 2, 8],
        [CabinType.Business, 'ACDF', 1, 4],
      ]);
      expect(map.cabins[0].seats[7]).toEqual({ seatId: '2B', row: 2, letter: 'B', available: true });
      expect(map.cabins.every((cabin) => cabin.seats.every((seat) => seat.available))).toBe(true);
    });

    it('marks seats of Confirmed and unexpired Pending Payment bookings as taken, per cabin', async () => {
      const target = await flight();
      await holding(target, ['1A', '1B'], FlightBookingStatus.Confirmed);
      await holding(target, ['2A'], FlightBookingStatus.PendingPayment, new Date(NOW.getTime() + 5 * 60_000));
      await holding(target, ['2B'], FlightBookingStatus.PendingPayment, null);

      const map = await seats.getSeatMap(target.id);

      expect(available(map)).toEqual({ '1A': false, '1B': false, '1C': true, '1D': true, '1E': true, '1F': true, '2A': false, '2B': false });
      // Same seat IDs in another cabin are independent.
      expect(available(map, 1)).toEqual({ '1A': true, '1C': true, '1D': true, '1F': true });
    });

    it('releases seats of expired holds and of Expired, Cancelled or Completed bookings without any clean-up', async () => {
      const target = await flight();
      await holding(target, ['1A'], FlightBookingStatus.PendingPayment, new Date(NOW.getTime() - 1)); // hold expired, not processed
      await holding(target, ['1B'], FlightBookingStatus.Expired);
      await holding(target, ['1C'], FlightBookingStatus.Cancelled);
      await holding(target, ['1D'], FlightBookingStatus.Completed);

      const map = await seats.getSeatMap(target.id);

      expect(map.cabins[0].seats.every((seat) => seat.available)).toBe(true);
      expect(await assignments.countDocuments()).toBe(4);
    });

    it('never reveals who holds a seat', async () => {
      const target = await flight();
      const { booking, userId } = await holding(target, ['1A'], FlightBookingStatus.Confirmed);
      const passengerId = (await assignments.findOne().lean())!.passengerId;

      const json = JSON.stringify(await seats.getSeatMap(target.id));

      for (const secret of [booking.id, userId.toString(), passengerId.toString()]) expect(json).not.toContain(secret);
      for (const key of ['bookingId', 'passengerId', 'userId', 'assignedAt', 'bookedSeats', 'heldSeats']) expect(json).not.toContain(`"${key}"`);
    });

    it.each([
      ['Cancelled', { status: FlightStatus.Cancelled }],
      ['Departed', { status: FlightStatus.Departed }],
    ])('returns 404 for a %s flight', async (_label, overrides) => {
      const target = await flight(overrides as Partial<Flight>);
      await expect(seats.getSeatMap(target.id)).rejects.toThrow(new NotFoundException('Flight not found'));
    });

    it('returns 404 once the departure time is reached, for deactivated airlines, and for unknown or malformed IDs', async () => {
      const target = await flight();
      currentTime = new Date('2030-12-05T10:00:00.000Z');
      await expect(seats.getSeatMap(target.id)).rejects.toThrow(NotFoundException);
      currentTime = NOW;
      await airlines.updateOne({ _id: egyptAir }, { $set: { status: ProviderStatus.Deactivated } });
      await expect(seats.getSeatMap(target.id)).rejects.toThrow(NotFoundException);
      await expect(seats.getSeatMap(new Types.ObjectId().toString())).rejects.toThrow(new NotFoundException('Flight not found'));
      await expect(seats.getSeatMap('not-an-id')).rejects.toThrow(new NotFoundException('Flight not found'));
    });
  });

  describe('assignment uniqueness (what seat selection relies on)', () => {
    it('lets exactly one of two concurrent inserts take the same seat', async () => {
      const target = await flight();
      const base = { flightId: target._id, cabinId: target.cabins[0]._id, seatId: '1A', assignedAt: NOW };

      const results = await Promise.allSettled([
        assignments.create({ ...base, bookingId: new Types.ObjectId(), passengerId: new Types.ObjectId() }),
        assignments.create({ ...base, bookingId: new Types.ObjectId(), passengerId: new Types.ObjectId() }),
      ]);

      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect((results.find((result) => result.status === 'rejected') as PromiseRejectedResult).reason).toMatchObject({ code: 11000 });
    });

    it('allows the same seat ID in different cabins, but only one seat per passenger of a booking', async () => {
      const target = await flight();
      const bookingId = new Types.ObjectId();
      const passengerId = new Types.ObjectId();
      await assignments.create({ flightId: target._id, cabinId: target.cabins[0]._id, seatId: '1A', bookingId, passengerId, assignedAt: NOW });
      await expect(assignments.create({
        flightId: target._id, cabinId: target.cabins[1]._id, seatId: '1A', bookingId: new Types.ObjectId(), passengerId: new Types.ObjectId(), assignedAt: NOW,
      })).resolves.toBeDefined();
      await expect(assignments.create({
        flightId: target._id, cabinId: target.cabins[0]._id, seatId: '1B', bookingId, passengerId, assignedAt: NOW,
      })).rejects.toMatchObject({ code: 11000 });
    });

    it('rejects malformed seat IDs at the schema level', async () => {
      const target = await flight();
      await expect(assignments.create({
        flightId: target._id, cabinId: target.cabins[0]._id, seatId: '12a', bookingId: new Types.ObjectId(), passengerId: new Types.ObjectId(), assignedAt: NOW,
      })).rejects.toThrow(/seatId/);
    });
  });

  describe('seat count changes (FLT-05)', () => {
    it('rejects lowering totalSeats when it would remove a seat a passenger holds', async () => {
      const target = await flight({ cabins: [{ type: CabinType.Economy, totalSeats: 12, bookedSeats: 1, heldSeats: 0, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }] } as Partial<Flight>);
      await holding(target, ['2D'], FlightBookingStatus.Confirmed);

      const attempt = cabinsService.updateCabin(moderator, target.id, target.cabins[0]._id.toString(), { totalSeats: 9 });

      const error = await attempt.catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({
        errors: [{ field: 'totalSeats', messages: ['totalSeats cannot remove seats already selected by passengers: 2D'] }],
      });
      expect((await flights.findById(target.id).lean())!.cabins[0].totalSeats).toBe(12);
    });

    it('allows lowering totalSeats when the removed seats are free or only held by expired bookings', async () => {
      const target = await flight({ cabins: [{ type: CabinType.Economy, totalSeats: 12, bookedSeats: 1, heldSeats: 0, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }] } as Partial<Flight>);
      await holding(target, ['1A'], FlightBookingStatus.Confirmed); // kept by the new layout
      await holding(target, ['2F'], FlightBookingStatus.Expired); // removed, but no longer held

      await expect(cabinsService.updateCabin(moderator, target.id, target.cabins[0]._id.toString(), { totalSeats: 6 }))
        .resolves.toMatchObject({ cabin: { totalSeats: 6 } });
    });

    it('rejects a resize when a seat is selected between its seat check and its write (FLT-28 part 2 race)', async () => {
      const target = await flight({ cabins: [{ type: CabinType.Economy, totalSeats: 12, bookedSeats: 1, heldSeats: 0, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23 }] } as Partial<Flight>);
      const { booking } = await holding(target, ['1A'], FlightBookingStatus.Confirmed); // 1A survives the resize
      // Runs the real check, then does what a concurrent seat selection commits: an assignment plus a flight touch.
      const racing = {
        assertResizeKeepsHeldSeats: async (...args: Parameters<FlightSeatsService['assertResizeKeepsHeldSeats']>) => {
          await seats.assertResizeKeepsHeldSeats(...args);
          await assignments.create({ flightId: target._id, cabinId: target.cabins[0]._id, seatId: '2D', bookingId: booking._id, passengerId: new Types.ObjectId(), assignedAt: NOW });
          await flights.updateOne({ _id: target._id }, { $currentDate: { updatedAt: true } }, { timestamps: false });
        },
      } as unknown as FlightSeatsService;
      const flightsService = new FlightsService({} as AirportReferenceService, flights, users, airlines, clock);
      const currency = { getCurrency: async () => 'EGP' } as unknown as PlatformCurrencyService;
      const racingCabins = new FlightCabinsService(flightsService, currency, flights, undefined, clock, racing);

      await expect(racingCabins.updateCabin(moderator, target.id, target.cabins[0]._id.toString(), { totalSeats: 9 }))
        .rejects.toThrow('The cabin changed while it was being edited; reload and try again');
      expect((await flights.findById(target.id).lean())!.cabins[0].totalSeats).toBe(12);
    });

    it('does not check seats when the count increases or only the price changes', async () => {
      const target = await flight();
      await holding(target, ['2B'], FlightBookingStatus.Confirmed);
      await expect(cabinsService.updateCabin(moderator, target.id, target.cabins[0]._id.toString(), { totalSeats: 20 })).resolves.toBeDefined();
      await expect(cabinsService.updateCabin(moderator, target.id, target.cabins[0]._id.toString(), { price: 50000 })).resolves.toBeDefined();
    });
  });
});
