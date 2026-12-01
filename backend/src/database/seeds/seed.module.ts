import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import configuration from '../../config/configuration';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { Attraction, AttractionSchema } from '../../common/reference/attraction.schema';
import { DatabaseModule } from '../database.module';
import { User, UserSchema } from '../../modules/auth/schemas/user.schema';

/** Minimal application context for the setup-time reference-data seed (GEN-12, FLT-02). */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: ['.env.local', '.env'],
    }),
    DatabaseModule.forRoot(),
    MongooseModule.forFeature([
      { name: Country.name, schema: CountrySchema },
      { name: City.name, schema: CitySchema },
      { name: Airport.name, schema: AirportSchema },
      { name: Attraction.name, schema: AttractionSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
})
export class SeedModule {}
