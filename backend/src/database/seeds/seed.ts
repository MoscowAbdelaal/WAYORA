import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Connection, Model } from 'mongoose';
import configuration from '../../config/configuration';
import { Airport } from '../../common/reference/airport.schema';
import { Attraction } from '../../common/reference/attraction.schema';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { User } from '../../modules/auth/schemas/user.schema';
import { initialAdminConfigFromEnv, seedInitialAdmin } from './admin.seeder';
import { AdminAuditLog } from '../../modules/admin/schemas/admin-audit-log.schema';
import { Airline } from '../../modules/airlines/schemas/airline.schema';
import { AuthSession } from '../../modules/auth/schemas/auth-session.schema';
import { BlogComment } from '../../modules/blog/schemas/blog-comment.schema';
import { BlogLike } from '../../modules/blog/schemas/blog-like.schema';
import { BlogPost } from '../../modules/blog/schemas/blog-post.schema';
import { FlightBooking } from '../../modules/flight-bookings/schemas/flight-booking.schema';
import { Flight } from '../../modules/flights/schemas/flight.schema';
import { FlightSeatAssignment } from '../../modules/flights/schemas/flight-seat-assignment.schema';
import { HotelReservation } from '../../modules/hotel-bookings/schemas/hotel-reservation.schema';
import { HotelReview } from '../../modules/hotels/schemas/hotel-review.schema';
import { HotelRoom } from '../../modules/hotels/schemas/hotel-room.schema';
import { Hotel } from '../../modules/hotels/schemas/hotel.schema';
import { MediaAsset } from '../../modules/media/schemas/media-asset.schema';
import { Notification } from '../../modules/notifications/schemas/notification.schema';
import { Payment } from '../../modules/payments/schemas/payment.schema';
import { PolicyAcceptance } from '../../modules/payments/schemas/policy-acceptance.schema';
import { Refund } from '../../modules/payments/schemas/refund.schema';
import { ContentReport } from '../../modules/reports/schemas/content-report.schema';
import { Itinerary } from '../../itineraries/schemas/itinerary.schema';
import { Favourite } from '../../itineraries/schemas/favourite.schema';
import { DemoSeedModels, seedDemoData, SEED_ACCOUNT_SPECS, verifyDemoData } from './demo-data.seeder';
import { loadReferenceDatasets, seedReferenceData } from './reference-data.seeder';
import { SeedModule } from './seed.module';
import { SeedMode, validateSeedTarget } from './seed-safety';

async function main(): Promise<void> {
  const logger = new Logger('WAYORASeed');
  // Load .env values before resolving the dedicated seed URI; never fall back to MONGODB_URI.
  ConfigModule.forRoot({ isGlobal: true, load: [configuration], envFilePath: ['.env.local', '.env', 'backend/.env'] });
  const mode = readMode(process.argv.slice(2));
  const target = validateSeedTarget(process.env, mode, process.argv.slice(2));
  if (!process.env.SEED_DEV_PASSWORD) throw new Error('SEED_DEV_PASSWORD must be set; see docs/qa/README.md');
  const initialAdmin = mode === 'verify' ? undefined : initialAdminConfigFromEnv();
  if (initialAdmin && SEED_ACCOUNT_SPECS.some((account) => account.email === initialAdmin.email.toLowerCase())) {
    throw new Error('ADMIN_EMAIL must be different from the demo QA account emails');
  }
  if (mode !== 'verify' && !process.env.PLATFORM_CURRENCY?.trim()) {
    throw new Error('PLATFORM_CURRENCY must be set and supported by Countries.csv');
  }
  const app = await NestFactory.createApplicationContext(SeedModule.forSeedDatabase(target.uri), {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const connection = app.get<Connection>(getConnectionToken());
    if (connection.name !== target.databaseName) {
      throw new Error('Connected database name does not match the validated SEED_DB_NAME target');
    }
    if (mode === 'reset') {
      await connection.dropDatabase();
      logger.warn(`Cleared dedicated seed database ${target.databaseName}`);
    }

    const models = resolveModels(app);
    if (mode === 'verify') {
      await writeVerificationReport(logger, models, process.env.SEED_DEV_PASSWORD);
      return;
    }

    const adminResult = await seedInitialAdmin(models.users, initialAdmin!);
    logger.log(`Configured initial admin ${adminResult.email} (${adminResult.created ? 'created' : 'already exists'})`);

    if (!process.env.PLATFORM_CURRENCY) throw new Error('PLATFORM_CURRENCY must be set and supported by Countries.csv');
    const references = await seedReferenceData({
      countries: models.countries,
      cities: models.cities,
      airports: models.airports,
      attractions: models.attractions,
    }, await loadReferenceDatasets());
    for (const result of references) {
      logger.log(`${result.dataset}: ${result.records} canonical rows (${result.inserted} inserted, ${result.updated} updated)`);
    }

    const seedPassword = process.env.SEED_DEV_PASSWORD;
    if (!seedPassword) throw new Error('SEED_DEV_PASSWORD must be set before seeding; see docs/qa/README.md');
    const results = await seedDemoData(models, {
      password: seedPassword,
      currency: process.env.PLATFORM_CURRENCY.trim().toUpperCase(),
    });
    logger.log('Seed collection counts:');
    for (const [collection, count] of Object.entries(results.counts).sort(([a], [b]) => a.localeCompare(b))) {
      logger.log(`${collection.padEnd(30)} ${String(count).padStart(5)} total; ${results.inserted[collection] ?? 0} newly created`);
    }
    logger.log(`Seeded database: ${target.databaseName}`);
  } finally {
    await app.close();
  }
}

function readMode(args: readonly string[]): SeedMode {
  const modeFlag = args.find((arg) => arg.startsWith('--mode='));
  const value = modeFlag?.slice('--mode='.length) ?? 'seed';
  if (value !== 'seed' && value !== 'reset' && value !== 'verify') throw new Error('Use --mode=seed, --mode=reset, or --mode=verify');
  return value;
}

function resolveModels(app: Awaited<ReturnType<typeof NestFactory.createApplicationContext>>): DemoSeedModels {
  const get = <T>(name: string) => app.get<Model<T>>(getModelToken(name));
  return {
    countries: get<Country>(Country.name), cities: get<City>(City.name), airports: get<Airport>(Airport.name),
    attractions: get<Attraction>(Attraction.name), users: get<User>(User.name), authSessions: get<AuthSession>(AuthSession.name),
    airlines: get<Airline>(Airline.name), flights: get<Flight>(Flight.name), flightSeatAssignments: get<FlightSeatAssignment>(FlightSeatAssignment.name),
    flightBookings: get<FlightBooking>(FlightBooking.name), hotels: get<Hotel>(Hotel.name), hotelRooms: get<HotelRoom>(HotelRoom.name),
    hotelReservations: get<HotelReservation>(HotelReservation.name), hotelReviews: get<HotelReview>(HotelReview.name),
    payments: get<Payment>(Payment.name), policyAcceptances: get<PolicyAcceptance>(PolicyAcceptance.name), refunds: get<Refund>(Refund.name),
    blogPosts: get<BlogPost>(BlogPost.name), blogComments: get<BlogComment>(BlogComment.name), blogLikes: get<BlogLike>(BlogLike.name),
    itineraries: get<Itinerary>(Itinerary.name), favourites: get<Favourite>(Favourite.name), notifications: get<Notification>(Notification.name),
    reports: get<ContentReport>(ContentReport.name), mediaAssets: get<MediaAsset>(MediaAsset.name), auditLogs: get<AdminAuditLog>(AdminAuditLog.name),
  };
}

async function writeVerificationReport(logger: Logger, models: DemoSeedModels, password: string): Promise<void> {
  const failures = await verifyDemoData(models, password);
  const rows = failures.length
    ? failures.map((failure) => ['seed-integrity', 'FAIL', failure])
    : [['seed-integrity', 'PASS', 'All implemented seed integrity checks passed']];
  const csv = ['Check,Result,Details', ...rows.map((row) => row.map(csvCell).join(','))].join('\n') + '\n';
  const reportPath = resolve(process.cwd(), '../docs/qa/seed-verify-report.csv');
  await mkdir(resolve(process.cwd(), '../docs/qa'), { recursive: true });
  await writeFile(reportPath, csv, 'utf8');
  if (failures.length) {
    logger.error(`Verification failed (${failures.length} findings). Report: ${reportPath}`);
    for (const failure of failures) logger.error(`FAIL ${failure}`);
    process.exitCode = 1;
  } else logger.log(`PASS seed integrity. Report: ${reportPath}`);
}

function csvCell(value: string): string { return `"${value.replaceAll('"', '""')}"`; }

main().catch((error: unknown) => {
  new Logger('WAYORASeed').error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
