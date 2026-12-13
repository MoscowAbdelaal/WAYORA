import { DynamicModule, Module, ModuleMetadata, Provider } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { NotificationModule } from '../notifications/notification.module';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { FlightBookingsModule } from '../flight-bookings/flight-bookings.module';
import { AirlineFlightsController } from './airline-flights.controller';
import { AirlineFlightsService } from './airline-flights.service';
import { AirportReferenceService } from './airport-reference.service';
import { AirportTimeZoneCheck } from './airport-time-zone.check';
import { AirportsController } from './airports.controller';
import { FlightBaggageController } from './flight-baggage.controller';
import { FlightBaggageService } from './flight-baggage.service';
import { FlightCabinsController } from './flight-cabins.controller';
import { FlightCancellationPolicyService } from './flight-cancellation-policy.service';
import { FlightCabinsService } from './flight-cabins.service';
import { FlightCancellationService } from './flight-cancellation.service';
import { FlightDetailsController } from './flight-details.controller';
import { FlightDetailsService } from './flight-details.service';
import { FlightEditingService } from './flight-editing.service';
import { FlightManifestController } from './flight-manifest.controller';
import { FlightManifestService } from './flight-manifest.service';
import { FlightSeatsController } from './flight-seats.controller';
import { FlightSeatsService } from './flight-seats.service';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import { FlightDepartureJob } from './flight-departure.job';
import { FlightInventoryService } from './flight-inventory.service';
import { FlightSearchController } from './flight-search.controller';
import { FlightSearchService } from './flight-search.service';
import { FlightsController } from './flights.controller';
import { FlightsService } from './flights.service';
import { Flight, FlightSchema } from './schemas/flight.schema';
import { FlightSeatAssignment, FlightSeatAssignmentSchema } from './schemas/flight-seat-assignment.schema';

@Module({})
export class FlightsModule {
  /**
   * The booking module registers its integrations here: FLIGHT_SEAT_HOLD_RELEASER,
   * FLIGHT_BOOKING_NOTIFICATION_SOURCE and FLIGHT_BOOKING_EDIT_GUARD (FLT-05),
   * FLIGHT_CANCELLATION_HANDLER (FLT-06).
   * See docs/architecture/flight-editing-integration.md and flight-cancellation-integration.md.
   */
  static forRoot(options: FlightsModuleOptions = {}): DynamicModule {
    return {
      module: FlightsModule,
      imports: [
        NotificationModule.forRoot(),
        ...(process.env.MONGODB_URI
          ? [
              MongooseModule.forFeature([
                { name: Airport.name, schema: AirportSchema },
                { name: City.name, schema: CitySchema },
                { name: Country.name, schema: CountrySchema },
                { name: Flight.name, schema: FlightSchema },
                { name: FlightSeatAssignment.name, schema: FlightSeatAssignmentSchema },
                { name: FlightBooking.name, schema: FlightBookingSchema },
                { name: Airline.name, schema: AirlineSchema },
                { name: User.name, schema: UserSchema },
              ]),
            ]
          : []),
        ...(options.imports ?? []),
      ],
      // FlightSearchController and AirlineFlightsController precede every `:id` route so `search` and `mine` are never read as IDs.
      controllers: [AirportsController, FlightSearchController, AirlineFlightsController, FlightsController, FlightCabinsController, FlightBaggageController, FlightDetailsController, FlightSeatsController, FlightManifestController],
      providers: [
        AirportReferenceService,
        AirportTimeZoneCheck,
        FlightsService,
        FlightCabinsService,
        FlightEditingService,
        FlightCancellationPolicyService,
        FlightCancellationService,
        FlightInventoryService,
        FlightBaggageService,
        FlightSearchService,
        FlightDetailsService,
        FlightSeatsService,
        FlightManifestService,
        AirlineFlightsService,
        FlightDepartureJob,
        { provide: FLIGHT_CLOCK, useValue: systemFlightClock },
        ...(options.providers ?? []),
      ],
      exports: [
        AirportReferenceService,
        FlightsService,
        FlightCabinsService,
        FlightCancellationPolicyService,
        FlightInventoryService,
        FlightBaggageService,
        FlightSearchService,
        FlightDetailsService,
        FlightSeatsService,
        FLIGHT_CLOCK,
        ...(options.imports?.some((moduleRef) =>
          typeof moduleRef === 'object' && moduleRef !== null &&
          'module' in moduleRef && moduleRef.module === FlightBookingsModule,
        ) ? [FlightBookingsModule] : []),
      ],
    };
  }
}

export interface FlightsModuleOptions {
  imports?: ModuleMetadata['imports'];
  providers?: Provider[];
}
