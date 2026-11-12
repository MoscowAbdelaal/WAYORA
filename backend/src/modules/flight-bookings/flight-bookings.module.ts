import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PaymentsModule } from '../payments/payments.module';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { FLIGHT_CLOCK, systemFlightClock } from '../flights/flight-clock';
import { FlightBookingsController } from './flight-bookings.controller';
import { FlightBookingService } from './flight-booking.service';
import { FlightBookingCancellationService } from './flight-booking-cancellation.service';
import { FlightBooking, FlightBookingSchema } from './schemas/flight-booking.schema';

/**
 * Flight booking creation and cancellation integration (FLT-19, FLT-21, FLT-06).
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
              { name: Flight.name, schema: FlightSchema },
              { name: Airline.name, schema: AirlineSchema },
            ])]
          : []),
      ],
      controllers: [FlightBookingsController],
      providers: [
        FlightBookingCancellationService,
        FlightBookingService,
        FlightInventoryService,
        { provide: FLIGHT_CLOCK, useValue: systemFlightClock },
      ],
      exports: [FlightBookingCancellationService, FlightBookingService],
    };
  }
}
