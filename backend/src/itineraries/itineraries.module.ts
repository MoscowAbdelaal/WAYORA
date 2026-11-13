import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ItinerariesController } from './itineraries.controller';
import { ItinerariesService } from './itineraries.service';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { City, CitySchema } from '../common/reference/city.schema';
import { PublicItinerariesController } from './public-itineraries.controller';
import { ItineraryCityGroupingService } from './itinerary-city-grouping.service';

@Module({})
export class ItinerariesModule {
  static forRoot(): DynamicModule {
    return {
      module: ItinerariesModule,
      imports: process.env.MONGODB_URI
        ? [
            MongooseModule.forFeature([
              { name: Itinerary.name, schema: ItinerarySchema },
              { name: Country.name, schema: CountrySchema },
              { name: City.name, schema: CitySchema },
            ]),
          ]
        : [],
      controllers: [PublicItinerariesController, ItinerariesController],
      providers: [ItinerariesService, ItineraryCityGroupingService],
      exports: [ItinerariesService, ItineraryCityGroupingService],
    };
  }
}
