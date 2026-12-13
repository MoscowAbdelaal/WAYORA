import { MongoMemoryServer } from 'mongodb-memory-server';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Airport } from '../../common/reference/airport.schema';
import { Attraction } from '../../common/reference/attraction.schema';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { User } from '../../modules/auth/schemas/user.schema';
import { HotelReservation } from '../../modules/hotel-bookings/schemas/hotel-reservation.schema';
import { HotelReservationStatus } from '../../modules/hotel-bookings/hotel-reservation-status';
import { HotelReview } from '../../modules/hotels/schemas/hotel-review.schema';
import { DEMO_LAST_SERVICE_DATE, DEMO_REFERENCE_DATE, DemoSeedModels, deterministicId, getDemoReferenceDate, MINIMUM_SEEDED_BOOKINGS, seedDemoData, verifyDemoData } from './demo-data.seeder';
import { loadReferenceDatasets, seedReferenceData } from './reference-data.seeder';
import { SeedModule } from './seed.module';

describe('demo data seeder', () => {
  let mongo: MongoMemoryServer;
  let app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>;
  let models: DemoSeedModels;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create({ instance: { ip: '127.0.0.1' } });
    app = await NestFactory.createApplicationContext(SeedModule.forSeedDatabase(mongo.getUri('wayora_seed_test')),
      { logger: false });
    const get = <T>(name: string) => app.get<Model<T>>(getModelToken(name));
    models = {
      countries: get<Country>(Country.name), cities: get<City>(City.name), airports: get<Airport>(Airport.name),
      attractions: get<Attraction>(Attraction.name), users: get<User>(User.name),
      authSessions: get('AuthSession'), airlines: get('Airline'), flights: get('Flight'), flightSeatAssignments: get('FlightSeatAssignment'),
      flightBookings: get('FlightBooking'), hotels: get('Hotel'), hotelRooms: get('HotelRoom'), hotelReservations: get<HotelReservation>('HotelReservation'),
      hotelReviews: get<HotelReview>('HotelReview'), payments: get('Payment'), policyAcceptances: get('PolicyAcceptance'), refunds: get('Refund'),
      blogPosts: get('BlogPost'), blogComments: get('BlogComment'), blogLikes: get('BlogLike'), itineraries: get('Itinerary'),
      favourites: get('Favourite'), notifications: get('Notification'), reports: get('ContentReport'), mediaAssets: get('MediaAsset'), auditLogs: get('AdminAuditLog'),
    } as DemoSeedModels;
    await seedReferenceData({ countries: models.countries, cities: models.cities, airports: models.airports, attractions: models.attractions }, await loadReferenceDatasets());
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('uses the fixed dataset anchor instead of the machine clock', () => {
    expect(getDemoReferenceDate().toISOString()).toBe(DEMO_REFERENCE_DATE.toISOString());
    expect(DEMO_LAST_SERVICE_DATE).toBe('2027-12-31');
  });

  it('seeds repeatably, preserves references, and verifies password hashes and 2,000+ bookings', async () => {
    const options = { password: 'Wayora-Seed-Only-2026!', currency: 'EGP' };
    const first = await seedDemoData(models, options);
    expect(first.counts.flight_bookings + first.counts.hotel_reservations).toBeGreaterThanOrEqual(MINIMUM_SEEDED_BOOKINGS);
    expect(first.counts.flights).toBeGreaterThanOrEqual(1_500);
    expect(first.counts.hotels).toBeGreaterThanOrEqual(250);
    expect(first.counts.flight_bookings + first.counts.hotel_reservations).toBeGreaterThanOrEqual(2_000);
    const scheduled = await models.flights.find({ departureLocalDate: { $gte: '2026-12-01', $lte: DEMO_LAST_SERVICE_DATE } }).lean();
    expect(scheduled.length).toBeGreaterThanOrEqual(1_500);
    expect(scheduled.every((flight) => flight.arrivalTime > flight.departureTime)).toBe(true);
    const rooms = await models.hotelRooms.find({}).lean();
    expect(rooms).toHaveLength(500);
    expect(rooms.every((room) => room.availabilityPeriods.some((period) => period.startDate === '2026-12-01' && period.endDate === '2028-01-01'))).toBe(true);
    const failures = await verifyDemoData(models, options.password);
    const report = [
      ['Check', 'Result', 'Details', 'Target'],
      ['demo-seed-integrity', failures.length ? 'FAIL' : 'PASS', failures.length ? failures.join('; ') : JSON.stringify(first.counts), 'Temporary MongoMemoryServer only; configured MONGODB_URI_SEED was not used'],
    ].map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(',')).join('\n') + '\n';
    const reportDir = resolve(process.cwd(), '../docs/qa');
    await mkdir(reportDir, { recursive: true });
    await writeFile(resolve(reportDir, 'seed-verify-report.csv'), report, 'utf8');
    expect(failures).toEqual([]);

    const second = await seedDemoData(models, options);
    expect(second.inserted.users).toBe(0);
    expect(second.inserted.airlines).toBe(0);
    expect(second.inserted.flights).toBe(0);
    expect(second.inserted.hotels).toBe(0);
    expect(second.counts).toEqual(first.counts);
    expect(await verifyDemoData(models, options.password)).toEqual([]);

    const reviewFixtureId = deterministicId('hotel-reservation', '0212');
    const reviewFixture = await models.hotelReservations.findById(reviewFixtureId).lean().exec();
    expect(reviewFixture).toMatchObject({
      userId: deterministicId('user', 'traveler002@example.com'),
      status: HotelReservationStatus.Completed,
    });
    expect(await models.hotelReviews.exists({ reservationId: reviewFixtureId })).toBeNull();

    const airlineLogos = await models.airlines.find({}).select('code logo').lean().exec();
    expect(airlineLogos).toHaveLength(8);
    expect(new Set(airlineLogos.map((airline) => airline.logo.url)).size).toBe(8);
    expect(airlineLogos.every((airline) => airline.logo.url.endsWith('.jpg'))).toBe(true);

    const seededHotels = await models.hotels.find({}).select('cityId photos').lean().exec();
    const expectedPhotoDirectory: Record<string, string> = {
      cairo: '/seed/evaluation/courtyard-cairo/',
      dubai: '/seed/demo-hotels/dubai.jpg',
      london: '/seed/demo-hotels/london.jpg',
      new_york: '/seed/demo-hotels/new-york.jpg',
      paris: '/seed/demo-hotels/paris.jpg',
      tokyo: '/seed/demo-hotels/tokyo.jpg',
      riyadh: '/seed/demo-hotels/riyadh.jpg',
      frankfurt: '/seed/demo-hotels/frankfurt.jpg',
    };
    expect(seededHotels).toHaveLength(250);
    expect(seededHotels.every((hotel) => {
      const expected = expectedPhotoDirectory[hotel.cityId];
      const url = hotel.photos[0]?.url ?? '';
      return hotel.photos.length > 0 && (hotel.cityId === 'cairo' ? url.startsWith(expected) : url === expected);
    })).toBe(true);
    expect(new Set(seededHotels.map((hotel) => hotel.photos[0]?.url)).size).toBeGreaterThanOrEqual(10);

    const itinerary = await models.itineraries.findById(deterministicId('itinerary', '002')).lean().exec();
    expect(itinerary?.days[0].budgetEntries?.map((entry) => entry.category).sort()).toEqual(
      ['Accommodation', 'Activities', 'Food', 'In-city Transport'].sort(),
    );
    expect(itinerary?.days[0].budgetEntries?.every((entry) => Number(entry.amount.toString()) >= 12)).toBe(true);
    expect(itinerary?.days[0].activities?.[0].cost.toString()).not.toBe('25');
  }, 120_000);

  it('treats an absent legacy activities field as empty and reports malformed values', async () => {
    const itinerary = await models.itineraries.findOne({ 'days.0': { $exists: true } })
      .select('_id days').lean().exec() as any;
    expect(itinerary).toBeTruthy();
    const dayId = itinerary.days[0]._id;
    const collection = models.itineraries.collection as any;
    const filter = { _id: itinerary._id };

    try {
      await collection.updateOne(filter, { $unset: { 'days.0.activities': 1 } });
      expect(await verifyDemoData(models, 'Wayora-Seed-Only-2026!')).toEqual([]);

      await collection.updateOne(filter, { $set: { 'days.0.activities': 'not-an-array' } });
      expect(await verifyDemoData(models, 'Wayora-Seed-Only-2026!')).toContain(
        `Itinerary ${itinerary._id} day ${dayId} has invalid activities; expected an array`,
      );
    } finally {
      await collection.updateOne(filter, { $unset: { 'days.0.activities': 1 } });
    }
  }, 120_000);
});
