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
import { ExchangeRateSnapshot, ExchangeRateSnapshotSchema } from './schemas/exchange-rate-snapshot.schema';
import { User, UserSchema } from '../modules/auth/schemas/user.schema';
import { ExchangeRatesService } from './exchange-rates.service';
import { BudgetConversionService } from './budget-conversion.service';
import { BudgetConversionController } from './budget-conversion.controller';
import { HotelsModule } from '../modules/hotels/hotels.module';
import { ItineraryHotelSearchController } from './itinerary-hotel-search.controller';
import { ItineraryHotelSearchService } from './itinerary-hotel-search.service';

@Module({})
export class ItinerariesModule {
  static forRoot(hotelsModule: DynamicModule = HotelsModule.forRoot()): DynamicModule {
    return {
      module: ItinerariesModule,
      imports: [MediaModule.forRoot(), hotelsModule, ...(process.env.MONGODB_URI
        ? [
            MongooseModule.forFeature([
              { name: Itinerary.name, schema: ItinerarySchema },
              { name: Country.name, schema: CountrySchema },
              { name: City.name, schema: CitySchema },
              { name: Attraction.name, schema: AttractionSchema },
              { name: ExchangeRateSnapshot.name, schema: ExchangeRateSnapshotSchema },
              { name: User.name, schema: UserSchema },
            ]),
          ]
        : [])],
      controllers: [PublicItinerariesController, ItinerariesController, ItineraryActivitiesController, ItineraryActivityImagesController, TransportCostsController, BudgetEntriesController, BudgetConversionController, ItineraryHotelSearchController],
      providers: [ItinerariesService, ItineraryCityGroupingService, ItineraryActivitiesService, TransportCostsService, BudgetEntriesService, BudgetCalculatorService, ExchangeRatesService, BudgetConversionService, ItineraryHotelSearchService],
      exports: [ItinerariesService, ItineraryCityGroupingService, ItineraryActivitiesService, TransportCostsService, BudgetEntriesService, BudgetCalculatorService, ExchangeRatesService, BudgetConversionService],
    };
  }
}
