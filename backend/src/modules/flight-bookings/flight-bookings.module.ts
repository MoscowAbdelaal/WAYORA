import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { PaymentsModule } from '../payments/payments.module';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { FLIGHT_CLOCK, systemFlightClock } from '../flights/flight-clock';
import {
  FlightSeatAssignment,
  FlightSeatAssignmentSchema,
} from '../flights/schemas/flight-seat-assignment.schema';
import { FlightBookingSeatsController } from './flight-booking-seats.controller';
import { FlightBookingSeatsService } from './flight-booking-seats.service';
import { FlightBookingsController } from './flight-bookings.controller';
import { FlightBookingService } from './flight-booking.service';
import { FlightBookingReadService } from './flight-booking-read.service';
import { FlightBookingAdminReadAdapter } from './flight-booking-admin-read.adapter';
import { FlightBookingSummaryService } from './flight-booking-summary.service';
import { FlightBookingCancellationService } from './flight-booking-cancellation.service';
import { FlightSeatHoldService } from './flight-seat-hold.service';
import { FlightBookingCompletionService } from './flight-booking-completion.service';
import { FlightETicketService } from './flight-eticket.service';
import { FlightSeatAssignmentIndexMigration } from './flight-seat-assignment-index-migration';
import {
  FlightBooking,
  FlightBookingSchema,
} from './schemas/flight-booking.schema';

/**
 * Flight booking creation and cancellation integration (FLT-19, FLT-21, FLT-06), and seat selection
 * (FLT-28, optional) on the Flights module's seat layouts and seat assignments.
 */
@Module({})
export class FlightBookingsModule {
  static forRoot(): DynamicModule {
    return {
      module: FlightBookingsModule,
      imports: [
        PaymentsModule.forRoot(),
        ...(process.env.MONGODB_URI
          ? [MongooseModule.forFeature([
              { name: FlightBooking.name, schema: FlightBookingSchema },
              { name: User.name, schema: UserSchema },
              { name: Flight.name, schema: FlightSchema },
              { name: Airline.name, schema: AirlineSchema },
              { name: Airport.name, schema: AirportSchema },
              { name: FlightSeatAssignment.name, schema: FlightSeatAssignmentSchema },
            ])]
          : []),
      ],
      controllers: [FlightBookingsController, FlightBookingSeatsController],
      providers: [
        FlightBookingCancellationService,
        FlightBookingService,
        FlightBookingReadService,
        FlightBookingAdminReadAdapter,
        FlightBookingSummaryService,
        FlightBookingSeatsService,
        FlightSeatAssignmentIndexMigration,
        FlightSeatHoldService,
        FlightBookingCompletionService,
        FlightETicketService,
        FlightInventoryService,
        { provide: FLIGHT_CLOCK, useValue: systemFlightClock },
      ],
      exports: [
        FlightBookingReadService,
        FlightBookingAdminReadAdapter,
        FlightBookingCancellationService,
        FlightBookingService,
        FlightBookingSummaryService,
        FlightBookingSeatsService,
        FlightSeatHoldService,
        FlightBookingCompletionService,
      ],
    };
  }
}
