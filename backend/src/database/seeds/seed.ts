import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Airport } from '../../common/reference/airport.schema';
import { Attraction } from '../../common/reference/attraction.schema';
import { City } from '../../common/reference/city.schema';
import { Country } from '../../common/reference/country.schema';
import { User } from '../../modules/auth/schemas/user.schema';
import { loadReferenceDatasets, seedReferenceData } from './reference-data.seeder';
import { initialAdminConfigFromEnv, seedInitialAdmin } from './admin.seeder';
// Importing SeedModule evaluates ConfigModule.forRoot(), which loads backend/.env into process.env.
import { SeedModule } from './seed.module';

/** Setup entry point: `npm run seed` creates the initial admin and loads reference data idempotently. */
async function seed() {
  const logger = new Logger('SetupSeed');
  if (!process.env.MONGODB_URI) {
    throw new Error('MONGODB_URI must be set in backend/.env before running the reference-data seed');
  }

  const app = await NestFactory.createApplicationContext(SeedModule, { logger: ['error', 'warn', 'log'] });
  try {
    const admin = await seedInitialAdmin(
      app.get<Model<User>>(getModelToken(User.name)),
      initialAdminConfigFromEnv(),
    );
    logger.log(`Initial admin ${admin.email} (${admin.created ? 'created' : 'already exists'})`);
    const results = await seedReferenceData(
      {
        countries: app.get<Model<Country>>(getModelToken(Country.name)),
        cities: app.get<Model<City>>(getModelToken(City.name)),
        airports: app.get<Model<Airport>>(getModelToken(Airport.name)),
        attractions: app.get<Model<Attraction>>(getModelToken(Attraction.name)),
      },
      await loadReferenceDatasets(),
    );
    for (const result of results) {
      logger.log(
        `${result.dataset}: ${result.records} records (${result.inserted} inserted, ${result.updated} updated)`,
      );
    }
  } finally {
    await app.close();
  }
}

seed().catch((error: unknown) => {
  new Logger('ReferenceSeed').error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
