import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PaymentsModule } from '../payments/payments.module';
import { FlightBookingCancellationService } from './flight-booking-cancellation.service';
import { FlightBooking, FlightBookingSchema } from './schemas/flight-booking.schema';

/**
 * Flight bookings (FLT-19 to FLT-26, GEN-11). Currently holds only the minimal booking model and the
 * airline-cancellation handler needed by FLT-06; the booking owner builds the rest on top of it.
 */
@Module({})
export class FlightBookingsModule {
  static forRoot(): DynamicModule {
    return {
      module: FlightBookingsModule,
      imports: [
        PaymentsModule.forRoot(),
        ...(process.env.MONGODB_URI
          ? [MongooseModule.forFeature([{ name: FlightBooking.name, schema: FlightBookingSchema }])]
          : []),
      ],
      providers: [FlightBookingCancellationService],
      exports: [FlightBookingCancellationService],
    };
  }
}
