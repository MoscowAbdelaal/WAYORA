import { BadRequestException, ConflictException, ForbiddenException, Logger, NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { loadReferenceDatasets, seedReferenceData } from '../../database/seeds/reference-data.seeder';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserRole, UserSchema } from '../auth/schemas/user.schema';
import { NotificationService } from '../notifications/notification.service';
import { Notification, NotificationSchema } from '../notifications/schemas/notification.schema';
import { AirportReferenceService } from './airport-reference.service';
import { CabinType } from './cabin-type';
import { ConfirmedFlightBooking, FlightBookingNotificationSource, FlightSeatHoldReleaser } from './flight-booking-integration';
import { FlightCabinsService } from './flight-cabins.service';
import { FlightEditingService } from './flight-editing.service';
import { FlightStatus } from './flight-status';
import { FlightsService } from './flights.service';
import { Flight, FlightSchema } from './schemas/flight.schema';

jest.setTimeout(120_000);

const platformCurrency = { getCurrency: jest.fn(async () => 'EGP') } as unknown as PlatformCurrencyService;

describe('Flight editing (FLT-05)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let flights: Model<Flight>;
  let users: Model<User>;
  let airlines: Model<Airline>;
  let notificationModel: Model<Notification>;
  let bookingRecords: Model<{ flightId: string; userId: string; status: string; price: number }>;
  let airportService: AirportReferenceService;
  let flightsService: FlightsService;
  let notifications: NotificationService;
  let egyptAir: Types.ObjectId;
  let moderator: AuthenticatedUser;
  let confirmedBookings: ConfirmedFlightBooking[];
  let bookingSource: FlightBookingNotificationSource & { listConfirmedBookings: jest.Mock };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-flight-editing-test' }).asPromise();
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    notificationModel = connection.model(Notification.name, NotificationSchema) as unknown as Model<Notification>;
    // Stand-in for the future booking collection, used to prove edits never touch stored booking prices.
    bookingRecords = connection.model('BookingStandIn', new mongoose.Schema({
      flightId: String, userId: String, status: String, price: Number,
    }, { collection: 'flight_bookings' })) as unknown as typeof bookingRecords;
    const airports = connection.model(Airport.name, AirportSchema) as unknown as Model<Airport>;
    const cities = connection.model(City.name, CitySchema) as unknown as Model<City>;
    const countries = connection.model(Country.name, CountrySchema) as unknown as Model<Country>;
    const attractions = connection.model(Attraction.name, AttractionSchema) as unknown as Model<Attraction>;
    await seedReferenceData({ airports, cities, countries, attractions }, await loadReferenceDatasets());
    airportService = new AirportReferenceService(airports, cities, countries);
    flightsService = new FlightsService(airportService, flights, users, airlines);
    notifications = new NotificationService(notificationModel);
  });

  beforeEach(async () => {
    await Promise.all([
      flights.deleteMany({}), users.deleteMany({}), airlines.deleteMany({}),
      notificationModel.deleteMany({}), bookingRecords.deleteMany({}),
    ]);
    await flights.createIndexes();
    egyptAir = await airline('MS');
    moderator = await account(UserRole.AirlineModerator, egyptAir);
    confirmedBookings = [];
    bookingSource = { listConfirmedBookings: jest.fn(async () => confirmedBookings) };
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  /** Pass null to simulate a deployment where the booking module has not registered its source yet. */
  const editing = (source: FlightBookingNotificationSource | null = bookingSource) =>
    new FlightEditingService(flightsService, airportService, notifications, source ?? undefined, flights);

  async function airline(code: string, status = ProviderStatus.Active) {
    return (await airlines.create({ name: `${code} Air`, code, status, logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
  }

  async function account(role: UserRole, assignedProviderId: Types.ObjectId | null = null): Promise<AuthenticatedUser> {
    const user = await users.create({
      name: role, email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash', role,
      termsAndPrivacyConsent: true, assignedProviderId,
    });
    return { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false };
  }

  /** MS985 CAI 2030-12-01T14:30 (12:30Z) -> LHR 2030-12-01T18:45 (18:45Z) with an Economy cabin. */
  async function flight(overrides: Partial<Flight> = {}) {
    return flights.create({
      flightNumber: 'MS985',
      airlineId: egyptAir,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: new Date('2030-12-01T12:30:00Z'),
      arrivalTime: new Date('2030-12-01T18:45:00Z'),
      departureLocalDate: '2030-12-01',
      status: FlightStatus.Scheduled,
      cabins: [{
        type: CabinType.Economy, totalSeats: 100, price: 45050, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23,
        bookedSeats: 0, heldSeats: 0,
      }],
      ...overrides,
    });
  }

  describe('PATCH /api/flights/:id (schedule)', () => {
    it('updates both times from airport-local input and stores UTC', async () => {
      const created = await flight();
      const result = await editing().updateSchedule(moderator, created.id, {
        departureTime: '2030-12-01T15:00', arrivalTime: '2030-12-01T19:15',
      });

      expect(result.flight).toMatchObject({
        departureTime: '2030-12-01T13:00:00.000Z',
        arrivalTime: '2030-12-01T19:15:00.000Z',
        departureLocalTime: '2030-12-01T15:00',
        arrivalLocalTime: '2030-12-01T19:15',
        status: FlightStatus.Scheduled,
      });
      expect(await flights.findById(created.id).lean()).toMatchObject({
        departureTime: new Date('2030-12-01T13:00:00Z'),
        arrivalTime: new Date('2030-12-01T19:15:00Z'),
        departureLocalDate: '2030-12-01',
      });
    });

    it('applies DST offsets of the stored airports (London summer time)', async () => {
      const created = await flight({
        departureAirport: 'LHR', arrivalAirport: 'JFK',
        departureTime: new Date('2030-07-15T09:00:00Z'), arrivalTime: new Date('2030-07-15T17:00:00Z'), departureLocalDate: '2030-07-15',
      });
      const result = await editing().updateSchedule(moderator, created.id, { departureTime: '2030-07-15T11:00', arrivalTime: '2030-07-15T14:00' });
      expect(result.flight).toMatchObject({ departureTime: '2030-07-15T10:00:00.000Z', arrivalTime: '2030-07-15T18:00:00.000Z' });
    });

    it('validates a single edited time against the stored other time', async () => {
      const created = await flight();
      // Departure stays 12:30Z; a new LHR arrival of 14:00 (14:00Z) is later, 12:00 (12:00Z) is not.
      await expect(editing().updateSchedule(moderator, created.id, { arrivalTime: '2030-12-01T14:00' }))
        .resolves.toMatchObject({ flight: { arrivalTime: '2030-12-01T14:00:00.000Z' } });
      await expect(editing().updateSchedule(moderator, created.id, { arrivalTime: '2030-12-01T12:00' }))
        .rejects.toMatchObject({ response: { errors: [{ field: 'arrivalTime' }] } });
      await expect(editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-01T17:00' })) // 15:00Z > arrival 14:00Z
        .rejects.toMatchObject({ response: { errors: [{ field: 'arrivalTime' }] } });
    });

    it('rejects an arrival that is not later than the departure in UTC, even when the local strings say otherwise', async () => {
      const created = await flight({ departureAirport: 'JFK', arrivalAirport: 'CAI', departureTime: new Date('2030-12-01T15:00:00Z'), arrivalTime: new Date('2030-12-02T02:00:00Z') });
      await expect(editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-01T10:00', arrivalTime: '2030-12-01T16:00' }))
        .rejects.toMatchObject({ response: { errors: [{ field: 'arrivalTime' }] } });
      expect((await flights.findById(created.id).lean())!.arrivalTime).toEqual(new Date('2030-12-02T02:00:00Z'));
    });

    it('rejects a departure in the past', async () => {
      const created = await flight();
      await expect(editing().updateSchedule(moderator, created.id, { departureTime: '2020-12-01T10:00' }))
        .rejects.toMatchObject({ response: { errors: [{ field: 'departureTime', messages: ['departureTime must be in the future'] }] } });
    });

    it('rejects DST gap times and invalid dates as field errors', async () => {
      const created = await flight({ departureAirport: 'LHR', arrivalAirport: 'CAI', departureTime: new Date('2030-03-30T10:00:00Z'), arrivalTime: new Date('2030-03-30T16:00:00Z'), departureLocalDate: '2030-03-30' });
      await expect(editing().updateSchedule(moderator, created.id, { departureTime: '2030-03-31T01:30' }))
        .rejects.toThrow(BadRequestException);
      await expect(editing().updateSchedule(moderator, created.id, { arrivalTime: '2030-02-30T10:00' }))
        .rejects.toMatchObject({ response: { errors: [{ field: 'arrivalTime' }] } });
    });

    it('rejects moving to a local date where the airline already flies the same flight number', async () => {
      await flight({ departureTime: new Date('2030-12-02T12:30:00Z'), arrivalTime: new Date('2030-12-02T18:45:00Z'), departureLocalDate: '2030-12-02' });
      const created = await flight();
      await expect(editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-02T09:00', arrivalTime: '2030-12-02T13:00' }))
        .rejects.toBeInstanceOf(ConflictException);
      expect((await flights.findById(created.id).lean())!.departureLocalDate).toBe('2030-12-01');
    });

    it('allows a new time on the same local date and a date the airline does not use', async () => {
      const created = await flight();
      await expect(editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-01T20:00', arrivalTime: '2030-12-02T01:00' }))
        .resolves.toBeDefined();
      await expect(editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-05T10:00', arrivalTime: '2030-12-05T15:00' }))
        .resolves.toMatchObject({ flight: { departureLocalTime: '2030-12-05T10:00' } });
      expect((await flights.findById(created.id).lean())!.departureLocalDate).toBe('2030-12-05');
    });

    it.each([FlightStatus.Departed, FlightStatus.Cancelled])('rejects editing a %s flight with 409', async (status) => {
      const created = await flight({ status });
      await expect(editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-01T15:00' }))
        .rejects.toThrow(`Only Scheduled flights can be edited; this flight is ${status}`);
    });

    it("forbids editing another airline's flight, unassigned moderators, and deactivated airlines", async () => {
      const emirates = await airline('EK');
      const ekFlight = await flight({ airlineId: emirates, flightNumber: 'EK1' });
      await expect(editing().updateSchedule(moderator, ekFlight.id, { departureTime: '2030-12-01T15:00' }))
        .rejects.toThrow("You can only edit your own airline's flights");
      await expect(editing().updateSchedule(await account(UserRole.AirlineModerator), ekFlight.id, { departureTime: '2030-12-01T15:00' }))
        .rejects.toBeInstanceOf(ForbiddenException);
      const suspended = await airline('SV', ProviderStatus.Deactivated);
      const svFlight = await flight({ airlineId: suspended, flightNumber: 'SV1' });
      await expect(editing().updateSchedule(await account(UserRole.AirlineModerator, suspended), svFlight.id, { departureTime: '2030-12-01T15:00' }))
        .rejects.toThrow('Your airline has been deactivated and cannot edit flights');
    });

    it('returns 404 for a missing flight and 400 for an empty edit', async () => {
      await expect(editing().updateSchedule(moderator, new Types.ObjectId().toString(), { departureTime: '2030-12-01T15:00' }))
        .rejects.toBeInstanceOf(NotFoundException);
      await expect(editing().updateSchedule(moderator, 'bad-id', { departureTime: '2030-12-01T15:00' }))
        .rejects.toBeInstanceOf(NotFoundException);
      const created = await flight();
      await expect(editing().updateSchedule(moderator, created.id, {})).rejects.toBeInstanceOf(BadRequestException);
    });

    describe('schedule-change notifications', () => {
      it('notifies the owner of every Confirmed booking with old and new local times after saving', async () => {
        const created = await flight();
        const [alice, bob] = [new Types.ObjectId().toString(), new Types.ObjectId().toString()];
        confirmedBookings = [{ bookingId: 'booking-1', userId: alice }, { bookingId: 'booking-2', userId: bob }];

        const result = await editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-01T15:00', arrivalTime: '2030-12-01T19:15' });

        expect(bookingSource.listConfirmedBookings).toHaveBeenCalledWith(created.id);
        expect(result.notifications).toEqual({ sent: 2, failed: 0 });
        const stored = await notificationModel.find().sort({ bookingId: 1 }).lean();
        expect(stored).toHaveLength(2);
        expect(stored[0]).toMatchObject({
          userId: alice,
          type: 'flight_schedule_change',
          category: 'flight',
          title: 'Flight MS985 schedule changed',
          eventId: created.id,
          bookingId: 'booking-1',
          readAt: null,
        });
        expect(stored[0].message).toBe(
          'The schedule of flight MS985 (CAI to LHR) has changed. ' +
          'Departure from CAI: 2030-12-01 14:30 -> 2030-12-01 15:00 (CAI local time). ' +
          'Arrival at LHR: 2030-12-01 18:45 -> 2030-12-01 19:15 (LHR local time).',
        );
      });

      it('does not notify bookings in other states (the source returns Confirmed bookings only)', async () => {
        const created = await flight();
        const allBookings = [
          { bookingId: 'b-confirmed', userId: 'u-confirmed', status: 'Confirmed' },
          { bookingId: 'b-pending', userId: 'u-pending', status: 'Pending Payment' },
          { bookingId: 'b-cancelled', userId: 'u-cancelled', status: 'Cancelled' },
          { bookingId: 'b-expired', userId: 'u-expired', status: 'Expired' },
        ];
        bookingSource.listConfirmedBookings.mockImplementation(async () =>
          allBookings.filter((booking) => booking.status === 'Confirmed').map(({ bookingId, userId }) => ({ bookingId, userId })));

        await editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-01T15:00' });
        expect((await notificationModel.find().lean()).map((entry) => entry.userId)).toEqual(['u-confirmed']);
      });

      it('sends one notification per booking even if the source repeats a booking', async () => {
        const created = await flight();
        confirmedBookings = [{ bookingId: 'b1', userId: 'u1' }, { bookingId: 'b1', userId: 'u1' }, { bookingId: 'b2', userId: 'u1' }];
        const result = await editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-01T15:00' });
        expect(result.notifications.sent).toBe(2);
      });

      it('sends nothing for rejected edits', async () => {
        const created = await flight();
        confirmedBookings = [{ bookingId: 'b1', userId: 'u1' }];
        await expect(editing().updateSchedule(moderator, created.id, { departureTime: '2020-01-01T10:00' })).rejects.toThrow();
        await expect(editing().updateSchedule(moderator, created.id, { arrivalTime: '2030-12-01T10:00' })).rejects.toThrow();
        expect(bookingSource.listConfirmedBookings).not.toHaveBeenCalled();
        expect(await notificationModel.countDocuments()).toBe(0);
      });

      it('sends nothing when the submitted times equal the stored times', async () => {
        const created = await flight();
        confirmedBookings = [{ bookingId: 'b1', userId: 'u1' }];
        const result = await editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-01T14:30', arrivalTime: '2030-12-01T18:45' });
        expect(result.notifications).toEqual({ sent: 0, failed: 0, skippedReason: 'Schedule unchanged' });
        expect(bookingSource.listConfirmedBookings).not.toHaveBeenCalled();
        expect(await notificationModel.countDocuments()).toBe(0);
      });

      it('saves the edit and logs a warning when no booking integration is registered', async () => {
        const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
        const created = await flight();
        const result = await editing(null).updateSchedule(moderator, created.id, { departureTime: '2030-12-01T15:00' });
        expect(result.notifications).toEqual({ sent: 0, failed: 0, skippedReason: 'No flight booking integration registered' });
        expect(warn).toHaveBeenCalledWith(expect.stringContaining('FLIGHT_BOOKING_NOTIFICATION_SOURCE'));
        expect((await flights.findById(created.id).lean())!.departureTime).toEqual(new Date('2030-12-01T13:00:00Z'));
        warn.mockRestore();
      });

      it('keeps the saved edit and reports failures when a notification cannot be created', async () => {
        const error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
        const created = await flight();
        confirmedBookings = [{ bookingId: 'b1', userId: 'u1' }, { bookingId: 'b2', userId: 'u2' }];
        jest.spyOn(notifications, 'createNotification').mockRejectedValueOnce(new Error('db down'));
        const result = await editing().updateSchedule(moderator, created.id, { departureTime: '2030-12-01T15:00' });
        expect(result.notifications).toEqual({ sent: 1, failed: 1 });
        expect((await flights.findById(created.id).lean())!.departureTime).toEqual(new Date('2030-12-01T13:00:00Z'));
        jest.restoreAllMocks();
        error.mockRestore();
      });
    });
  });

  describe('PATCH /api/flights/:id/cabins/:cabinId', () => {
    const cabinsService = (releaser?: FlightSeatHoldReleaser) =>
      new FlightCabinsService(flightsService, platformCurrency, flights, releaser);

    async function setInventory(flightId: string, bookedSeats: number, heldSeats: number) {
      await flights.updateOne({ _id: flightId }, { $set: { 'cabins.0.bookedSeats': bookedSeats, 'cabins.0.heldSeats': heldSeats } });
    }

    it('updates the price and increases the seat count', async () => {
      const created = await flight();
      const cabinId = created.cabins[0]._id.toString();
      const result = await cabinsService().updateCabin(moderator, created.id, cabinId, { price: 47500, totalSeats: 120 });
      expect(result).toEqual({
        flightId: created.id,
        cabin: {
          id: cabinId, type: 'Economy', totalSeats: 120, price: 47500, currency: 'EGP', freeBaggageAllowance: 1, maxBaggageWeightKg: 23,
          bookedSeats: 0, heldSeats: 0,
        },
      });
    });

    it('rejects reducing seats below booked plus held, and accepts exactly booked plus held', async () => {
      const created = await flight();
      const cabinId = created.cabins[0]._id.toString();
      await setInventory(created.id, 30, 10);

      const rejected = cabinsService().updateCabin(moderator, created.id, cabinId, { totalSeats: 39 });
      await expect(rejected).rejects.toBeInstanceOf(ConflictException);
      await expect(rejected).rejects.toMatchObject({
        response: { message: ['totalSeats cannot be lower than the 40 seats already booked or held (30 booked, 10 held)'] },
      });
      expect((await flights.findById(created.id).lean())!.cabins[0].totalSeats).toBe(100);

      await expect(cabinsService().updateCabin(moderator, created.id, cabinId, { totalSeats: 40 }))
        .resolves.toMatchObject({ cabin: { totalSeats: 40, bookedSeats: 30, heldSeats: 10 } });
    });

    it('does not count expired holds once the booking module releases them', async () => {
      const created = await flight();
      const cabinId = created.cabins[0]._id.toString();
      await setInventory(created.id, 30, 10); // 10 held seats, all expired
      const releaser: FlightSeatHoldReleaser = {
        releaseExpiredHolds: jest.fn(async (flightId: string) => {
          await flights.updateOne({ _id: flightId }, { $inc: { 'cabins.0.heldSeats': -10 } });
        }),
      };

      await expect(cabinsService(releaser).updateCabin(moderator, created.id, cabinId, { totalSeats: 30 }))
        .resolves.toMatchObject({ cabin: { totalSeats: 30, bookedSeats: 30, heldSeats: 0 } });
      expect(releaser.releaseExpiredHolds).toHaveBeenCalledWith(created.id);
    });

    it('is atomic against a hold that lands between the check and the save', async () => {
      const created = await flight();
      const cabinId = created.cabins[0]._id.toString();
      await setInventory(created.id, 30, 0);
      // The "releaser" hook runs just before the conditional update; simulate a concurrent hold there.
      const racingHold: FlightSeatHoldReleaser = {
        releaseExpiredHolds: async (flightId: string) => {
          await flights.updateOne({ _id: flightId }, { $inc: { 'cabins.0.heldSeats': 5 } });
        },
      };
      await expect(cabinsService(racingHold).updateCabin(moderator, created.id, cabinId, { totalSeats: 32 }))
        .rejects.toMatchObject({
          response: { message: ['totalSeats cannot be lower than the 35 seats already booked or held (30 booked, 5 held)'] },
        });
      expect((await flights.findById(created.id).lean())!.cabins[0].totalSeats).toBe(100);
    });

    it('allows a price-only edit regardless of reservations, and leaves stored booking prices unchanged', async () => {
      const created = await flight();
      const cabinId = created.cabins[0]._id.toString();
      await setInventory(created.id, 100, 0); // sold out
      await bookingRecords.create({ flightId: created.id, userId: 'u1', status: 'Confirmed', price: 45050 });

      await expect(cabinsService().updateCabin(moderator, created.id, cabinId, { price: 99900 }))
        .resolves.toMatchObject({ cabin: { price: 99900, totalSeats: 100 } });
      expect(await bookingRecords.findOne({ userId: 'u1' }).lean()).toMatchObject({ price: 45050 });
    });

    it('sends no notifications for price-only or seat-only edits', async () => {
      const created = await flight();
      const cabinId = created.cabins[0]._id.toString();
      await cabinsService().updateCabin(moderator, created.id, cabinId, { price: 50000 });
      await cabinsService().updateCabin(moderator, created.id, cabinId, { totalSeats: 150 });
      expect(await notificationModel.countDocuments()).toBe(0);
    });

    it('returns 404 for a missing flight or cabin and 409 for a non-Scheduled flight', async () => {
      const created = await flight();
      const cabinId = created.cabins[0]._id.toString();
      await expect(cabinsService().updateCabin(moderator, new Types.ObjectId().toString(), cabinId, { price: 1 }))
        .rejects.toThrow('Flight not found');
      await expect(cabinsService().updateCabin(moderator, created.id, new Types.ObjectId().toString(), { price: 1 }))
        .rejects.toThrow('Cabin not found');
      await expect(cabinsService().updateCabin(moderator, created.id, 'bad-id', { price: 1 }))
        .rejects.toThrow('Cabin not found');
      const cancelled = await flight({ flightNumber: 'MS7', status: FlightStatus.Cancelled });
      await expect(cabinsService().updateCabin(moderator, cancelled.id, cancelled.cabins[0]._id.toString(), { price: 1 }))
        .rejects.toThrow('Only Scheduled flights can be edited; this flight is Cancelled');
    });

    it("forbids editing another airline's cabin and rejects an empty edit", async () => {
      const emirates = await airline('EK');
      const ekFlight = await flight({ airlineId: emirates, flightNumber: 'EK1' });
      await expect(cabinsService().updateCabin(moderator, ekFlight.id, ekFlight.cabins[0]._id.toString(), { price: 1 }))
        .rejects.toBeInstanceOf(ForbiddenException);
      const created = await flight();
      await expect(cabinsService().updateCabin(moderator, created.id, created.cabins[0]._id.toString(), {}))
        .rejects.toBeInstanceOf(BadRequestException);
    });

    it('treats cabins without inventory counters (configured before FLT-05) as having none reserved', async () => {
      const created = await flight();
      await flights.updateOne({ _id: created.id }, { $unset: { 'cabins.0.bookedSeats': 1, 'cabins.0.heldSeats': 1 } });
      await expect(cabinsService().updateCabin(moderator, created.id, created.cabins[0]._id.toString(), { totalSeats: 1 }))
        .resolves.toMatchObject({ cabin: { totalSeats: 1, bookedSeats: 0, heldSeats: 0 } });
    });
  });
});
