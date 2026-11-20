import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { Booking, BookingSchema } from './schemas/booking.schema';
import { BookingsController } from './bookings.controller';
import { BookingsService } from './bookings.service';

@Module({})
export class BookingsModule {
  static forRoot(): DynamicModule {
    return {
      module: BookingsModule,
      imports: process.env.MONGODB_URI
        ? [
            MongooseModule.forFeature([
              { name: Booking.name, schema: BookingSchema },
              { name: Flight.name, schema: FlightSchema },
            ]),
          ]
        : [],
      controllers: [BookingsController],
      providers: [BookingsService],
      exports: [BookingsService],
    };
  }
}
