import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { FlightStatus } from '../flights/flight-status';
import { FlightBookingAdminReadAdapter } from '../flight-bookings/flight-booking-admin-read.adapter';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { User, UserSchema, UserRole } from '../auth/schemas/user.schema';
import { HotelReservationAdminReadAdapter } from '../hotel-bookings/hotel-reservation-admin-read.adapter';
import { HotelReservation, HotelReservationSchema } from '../hotel-bookings/schemas/hotel-reservation.schema';
import { HotelReservationStatus } from '../hotel-bookings/hotel-reservation-status';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { AdminBookingType } from './booking-read-repository';
import { AdminBookingsService } from './admin-bookings.service';
import { ListAdminBookingsQueryDto } from './dto/list-admin-bookings-query.dto';

describe('ACC-17 source booking read adapters', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let airlines: Model<Airline>;
  let flights: Model<Flight>;
  let flightBookings: Model<FlightBooking>;
  let hotels: Model<Hotel>;
  let hotelReservations: Model<HotelReservation>;
  let users: Model<User>;
  let service: AdminBookingsService;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } });
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-admin-booking-reads' }).asPromise();
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    flights = connection.model(Flight.name, FlightSchema) as unknown as Model<Flight>;
    flightBookings = connection.model(FlightBooking.name, FlightBookingSchema) as unknown as Model<FlightBooking>;
    hotels = connection.model(Hotel.name, HotelSchema) as unknown as Model<Hotel>;
    hotelReservations = connection.model(HotelReservation.name, HotelReservationSchema) as unknown as Model<HotelReservation>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    service = new AdminBookingsService(
      { getCurrency: async () => 'EGP' } as never,
      new FlightBookingAdminReadAdapter(flightBookings),
      new HotelReservationAdminReadAdapter(hotelReservations, hotels, users),
    );
  });

  beforeEach(async () => {
    await Promise.all([airlines.deleteMany({}), flights.deleteMany({}), flightBookings.deleteMany({}), hotels.deleteMany({}), hotelReservations.deleteMany({}), users.deleteMany({})]);
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  it('normalizes and combines live flight and hotel records in service-date order', async () => {
    const user = await users.create({
      name: 'Amina Hassan', email: 'amina@example.com', passwordHash: 'test-hash',
      role: UserRole.RegisteredUser, termsAndPrivacyConsent: true,
    });
    const airline = await airlines.create({ name: 'EgyptAir', code: 'MS', logo: { assetId: 'logo', url: 'https://example.test/ms.png' } });
    const flight = await flights.create({
      flightNumber: 'MS100', airlineId: airline._id, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2026-12-15T08:00:00Z'), arrivalTime: new Date('2026-12-15T12:00:00Z'),
      departureLocalDate: '2026-12-15', status: FlightStatus.Scheduled,
    });
    const hotel = await hotels.create({
      name: 'Nile View Hotel', address: '12 Corniche', cityId: 'cairo', countryCode: 'EG',
      description: 'Riverside stay', photos: [], starClassification: 4, amenities: [],
    });
    await flightBookings.create({
      bookingReference: 'K7QM2XWD', userId: user._id, flightId: flight._id, cabinId: new Types.ObjectId(),
      seats: 1, passengers: [{ firstName: 'Amina', lastName: 'Hassan', email: 'amina@example.com' }],
      status: FlightBookingStatus.Confirmed, totalAmount: { value: 45000, currency: 'EGP' },
    });
    await hotelReservations.create({
      bookingReference: 'H7QM2XWD', userId: user._id, hotelId: hotel._id, cityId: 'cairo', cityName: 'Cairo',
      countryCode: 'EG', countryName: 'Egypt', checkIn: '2026-12-14', checkOut: '2026-12-16', nights: 2,
      rooms: [{ roomId: new Types.ObjectId(), name: '101', type: 'Standard', beds: 1, maxOccupancy: 2, adults: 1,
        children: [], pricePerNight: 20000, currency: 'EGP', totalStayPrice: 40000 }],
      status: HotelReservationStatus.Confirmed, totalAmount: { value: 40000, currency: 'EGP' },
      holdExpiresAt: new Date('2026-12-10T10:10:00Z'),
    });

    const result = await service.listBookings(Object.assign(new ListAdminBookingsQueryDto(), { limit: 20, page: 1 }));

    expect(result.pagination).toMatchObject({ total: 2, page: 1, limit: 20 });
    expect(result.bookings.map(({ bookingType, bookingReference }) => [bookingType, bookingReference])).toEqual([
      [AdminBookingType.Flight, 'K7QM2XWD'],
      [AdminBookingType.Hotel, 'H7QM2XWD'],
    ]);
    expect(result.bookings[0]).toMatchObject({
      user: { id: user.id, name: 'Amina Hassan' },
      provider: { id: airline.id, name: 'EgyptAir' },
      dates: { startDate: new Date('2026-12-15T08:00:00Z'), endDate: new Date('2026-12-15T12:00:00Z') },
      amount: { value: 45000, currency: 'EGP' },
      status: FlightBookingStatus.Confirmed,
    });
    expect(result.bookings[1]).toMatchObject({
      provider: { id: hotel.id, name: 'Nile View Hotel' },
      dates: { startDate: new Date('2026-12-14T00:00:00Z'), endDate: new Date('2026-12-16T00:00:00Z') },
      amount: { value: 40000, currency: 'EGP' },
      status: HotelReservationStatus.Confirmed,
    });

    const hotelOnly = await service.listBookings(Object.assign(new ListAdminBookingsQueryDto(), {
      bookingType: AdminBookingType.Hotel,
      status: HotelReservationStatus.Confirmed,
      dateFrom: '2026-12-15T00:00:00.000Z',
      dateTo: '2026-12-15T23:59:59.999Z',
    }));
    expect(hotelOnly.bookings.map(({ bookingType, bookingReference }) => [bookingType, bookingReference])).toEqual([
      [AdminBookingType.Hotel, 'H7QM2XWD'],
    ]);
  });

  it('filters each type by unchanged source status and inclusive overlapping service dates', async () => {
    const user = await users.create({
      name: 'Traveler', email: 'traveler@example.com', passwordHash: 'test-hash',
      role: UserRole.RegisteredUser, termsAndPrivacyConsent: true,
    });
    const airline = await airlines.create({ name: 'EgyptAir', code: 'MS', logo: { assetId: 'logo', url: 'https://example.test/ms.png' } });
    const flight = await flights.create({
      flightNumber: 'MS101', airlineId: airline._id, departureAirport: 'CAI', arrivalAirport: 'LHR',
      departureTime: new Date('2026-12-15T08:00:00Z'), arrivalTime: new Date('2026-12-15T12:00:00Z'),
      departureLocalDate: '2026-12-15', status: FlightStatus.Scheduled,
    });
    await flightBookings.create({
      bookingReference: 'J8QM2XWD', userId: user._id, flightId: flight._id, cabinId: new Types.ObjectId(), seats: 1,
      passengers: [{ firstName: 'A', lastName: 'B', email: 'traveler@example.com' }], status: FlightBookingStatus.Confirmed,
      totalAmount: { value: 45000, currency: 'EGP' },
    });

    const result = await service.listBookings(Object.assign(new ListAdminBookingsQueryDto(), {
      bookingType: AdminBookingType.Flight,
      status: FlightBookingStatus.Confirmed,
      dateFrom: '2026-12-15T00:00:00.000Z',
      dateTo: '2026-12-15T23:59:59.999Z',
    }));

    expect(result.bookings.map(({ bookingType, status }) => [bookingType, status])).toEqual([
      [AdminBookingType.Flight, FlightBookingStatus.Confirmed],
    ]);
    expect(result.pagination.total).toBe(1);
  });
});
