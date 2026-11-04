import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { AirportReferenceService } from './airport-reference.service';
import { AirportsController } from './airports.controller';

@Module({})
export class FlightsModule {
  static forRoot(): DynamicModule {
    return {
      module: FlightsModule,
      imports: process.env.MONGODB_URI
        ? [
            MongooseModule.forFeature([
              { name: Airport.name, schema: AirportSchema },
              { name: City.name, schema: CitySchema },
              { name: Country.name, schema: CountrySchema },
            ]),
          ]
        : [],
      controllers: [AirportsController],
      providers: [AirportReferenceService],
      exports: [AirportReferenceService],
    };
  }
}
