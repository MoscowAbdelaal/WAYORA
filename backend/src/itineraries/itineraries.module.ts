import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ItinerariesController } from './itineraries.controller';
import { ItinerariesService } from './itineraries.service';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { City, CitySchema } from '../common/reference/city.schema';
import { PublicItinerariesController } from './public-itineraries.controller';
import { ItineraryCityGroupingService } from './itinerary-city-grouping.service';
import {
  Attraction,
  AttractionSchema,
} from '../common/reference/attraction.schema';
import { ItineraryActivitiesController } from './itinerary-activities.controller';
import { ItineraryActivitiesService } from './itinerary-activities.service';
import { MediaModule } from '../modules/media/media.module';
import { ItineraryActivityImagesController } from './itinerary-activity-images.controller';
import { TransportCostsController } from './transport-costs.controller';
import { TransportCostsService } from './transport-costs.service';
import { BudgetEntriesController } from './budget-entries.controller';
import { BudgetEntriesService } from './budget-entries.service';
import { BudgetCalculatorService } from './budget-calculator.service';
import {
  ExchangeRateSnapshot,
  ExchangeRateSnapshotSchema,
} from './schemas/exchange-rate-snapshot.schema';
import { User, UserSchema } from '../modules/auth/schemas/user.schema';
import { ExchangeRatesService } from './exchange-rates.service';
import { BudgetConversionService } from './budget-conversion.service';
import { BudgetConversionController } from './budget-conversion.controller';
import { HotelsModule } from '../modules/hotels/hotels.module';
import { ItineraryHotelSearchController } from './itinerary-hotel-search.controller';
import { ItineraryHotelSearchService } from './itinerary-hotel-search.service';
import { FlightsModule } from '../modules/flights/flights.module';
import { Airport, AirportSchema } from '../common/reference/airport.schema';
import { ItineraryFlightSearchController } from './itinerary-flight-search.controller';
import { ItineraryFlightSearchService } from './itinerary-flight-search.service';
import {
  FlightBooking,
  FlightBookingSchema,
} from '../modules/flight-bookings/schemas/flight-booking.schema';
import {
  HotelReservation,
  HotelReservationSchema,
} from '../modules/hotel-bookings/schemas/hotel-reservation.schema';
import { ItineraryBookingsService } from './itinerary-bookings.service';
import { ItineraryBookingsController } from './itinerary-bookings.controller';
import { ItineraryPdfController } from './itinerary-pdf.controller';
import { ItineraryPdfService } from './itinerary-pdf.service';
import { ItineraryPdfRenderer } from './itinerary-pdf.renderer';
import { Favourite, FavouriteSchema } from './schemas/favourite.schema';
import { Hotel, HotelSchema } from '../modules/hotels/schemas/hotel.schema';
import { FavouritesController } from './favourites.controller';
import { FavouritesService } from './favourites.service';

@Module({})
export class ItinerariesModule {
  static forRoot(
    hotelsModule: DynamicModule = HotelsModule.forRoot(),
    flightsModule: DynamicModule = FlightsModule.forRoot(),
  ): DynamicModule {
    return {
      module: ItinerariesModule,
      imports: [
        MediaModule.forRoot(),
        hotelsModule,
        flightsModule,
        ...(process.env.MONGODB_URI
          ? [
              MongooseModule.forFeature([
                { name: Itinerary.name, schema: ItinerarySchema },
                { name: Favourite.name, schema: FavouriteSchema },
                { name: Hotel.name, schema: HotelSchema },
                { name: Country.name, schema: CountrySchema },
                { name: Airport.name, schema: AirportSchema },
                { name: City.name, schema: CitySchema },
                { name: Attraction.name, schema: AttractionSchema },
                {
                  name: ExchangeRateSnapshot.name,
                  schema: ExchangeRateSnapshotSchema,
                },
                { name: User.name, schema: UserSchema },
                { name: FlightBooking.name, schema: FlightBookingSchema },
                { name: HotelReservation.name, schema: HotelReservationSchema },
              ]),
            ]
          : []),
      ],
      controllers: [
        PublicItinerariesController,
        ItinerariesController,
        FavouritesController,
        ItineraryActivitiesController,
        ItineraryActivityImagesController,
        TransportCostsController,
        BudgetEntriesController,
        BudgetConversionController,
        ItineraryHotelSearchController,
        ItineraryFlightSearchController,
        ItineraryBookingsController,
        ItineraryPdfController,
      ],
      providers: [
        ItinerariesService,
        FavouritesService,
        ItineraryCityGroupingService,
        ItineraryActivitiesService,
        TransportCostsService,
        BudgetEntriesService,
        BudgetCalculatorService,
        ExchangeRatesService,
        BudgetConversionService,
        ItineraryHotelSearchService,
        ItineraryFlightSearchService,
        ItineraryBookingsService,
        ItineraryPdfService,
        ItineraryPdfRenderer,
      ],
      exports: [
        ItinerariesService,
        ItineraryCityGroupingService,
        ItineraryActivitiesService,
        TransportCostsService,
        BudgetEntriesService,
        BudgetCalculatorService,
        ExchangeRatesService,
        BudgetConversionService,
      ],
    };
  }
}
