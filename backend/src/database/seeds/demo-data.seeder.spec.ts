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
import { DemoSeedModels, MINIMUM_SEEDED_BOOKINGS, seedDemoData, verifyDemoData } from './demo-data.seeder';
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
      flightBookings: get('FlightBooking'), hotels: get('Hotel'), hotelRooms: get('HotelRoom'), hotelReservations: get('HotelReservation'),
      hotelReviews: get('HotelReview'), payments: get('Payment'), policyAcceptances: get('PolicyAcceptance'), refunds: get('Refund'),
      blogPosts: get('BlogPost'), blogComments: get('BlogComment'), blogLikes: get('BlogLike'), itineraries: get('Itinerary'),
      favourites: get('Favourite'), notifications: get('Notification'), reports: get('ContentReport'), mediaAssets: get('MediaAsset'), auditLogs: get('AdminAuditLog'),
    } as DemoSeedModels;
    await seedReferenceData({ countries: models.countries, cities: models.cities, airports: models.airports, attractions: models.attractions }, await loadReferenceDatasets());
  }, 120_000);

  afterAll(async () => {
    await app?.close();
    await mongo?.stop();
  });

  it('seeds repeatably, preserves references, and verifies password hashes and 500+ bookings', async () => {
    const options = { password: 'Wayora-Seed-Only-2026!', currency: 'EGP' };
    const first = await seedDemoData(models, options);
    expect(first.counts.flight_bookings + first.counts.hotel_reservations).toBeGreaterThanOrEqual(MINIMUM_SEEDED_BOOKINGS);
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
  }, 120_000);
});
