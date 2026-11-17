import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ItinerariesController } from './itineraries.controller';
import { ItinerariesService } from './itineraries.service';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { City, CitySchema } from '../common/reference/city.schema';
import { PublicItinerariesController } from './public-itineraries.controller';
import { ItineraryCityGroupingService } from './itinerary-city-grouping.service';
import { Attraction, AttractionSchema } from '../common/reference/attraction.schema';
import { ItineraryActivitiesController } from './itinerary-activities.controller';
import { ItineraryActivitiesService } from './itinerary-activities.service';
import { MediaModule } from '../modules/media/media.module';
import { ItineraryActivityImagesController } from './itinerary-activity-images.controller';
import { TransportCostsController } from './transport-costs.controller';
import { TransportCostsService } from './transport-costs.service';
import { BudgetEntriesController } from './budget-entries.controller';
import { BudgetEntriesService } from './budget-entries.service';
import { BudgetCalculatorService } from './budget-calculator.service';

@Module({})
export class ItinerariesModule {
  static forRoot(): DynamicModule {
    return {
      module: ItinerariesModule,
      imports: [MediaModule.forRoot(), ...(process.env.MONGODB_URI
        ? [
            MongooseModule.forFeature([
              { name: Itinerary.name, schema: ItinerarySchema },
              { name: Country.name, schema: CountrySchema },
              { name: City.name, schema: CitySchema },
              { name: Attraction.name, schema: AttractionSchema },
            ]),
          ]
        : [])],
      controllers: [PublicItinerariesController, ItinerariesController, ItineraryActivitiesController, ItineraryActivityImagesController, TransportCostsController, BudgetEntriesController],
      providers: [ItinerariesService, ItineraryCityGroupingService, ItineraryActivitiesService, TransportCostsService, BudgetEntriesService, BudgetCalculatorService],
      exports: [ItinerariesService, ItineraryCityGroupingService, ItineraryActivitiesService, TransportCostsService, BudgetEntriesService, BudgetCalculatorService],
    };
  }
}
