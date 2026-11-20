import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import {
  FlightBooking,
  FlightBookingSchema,
} from '../flight-bookings/schemas/flight-booking.schema';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { BookingPoliciesController } from './booking-policies.controller';
import { BookingPolicyService } from './booking-policy.service';
import { RefundService } from './refund.service';
import {
  HotelReservationPolicySource,
  HotelReservationPolicySourceSchema,
} from './schemas/hotel-reservation-policy-source.schema';
import {
  PolicyAcceptance,
  PolicyAcceptanceSchema,
} from './schemas/policy-acceptance.schema';
import { Refund, RefundSchema } from './schemas/refund.schema';

@Module({})
export class PaymentsModule {
  static forRoot(): DynamicModule {
    return {
      module: PaymentsModule,
      imports: process.env.MONGODB_URI
        ? [
            MongooseModule.forFeature([
              { name: Refund.name, schema: RefundSchema },
              { name: FlightBooking.name, schema: FlightBookingSchema },
              { name: Flight.name, schema: FlightSchema },
              { name: Airline.name, schema: AirlineSchema },
              { name: Hotel.name, schema: HotelSchema },
              {
                name: HotelReservationPolicySource.name,
                schema: HotelReservationPolicySourceSchema,
              },
              { name: PolicyAcceptance.name, schema: PolicyAcceptanceSchema },
            ]),
          ]
        : [],
      controllers: [BookingPoliciesController],
      providers: [RefundService, BookingPolicyService],
      exports: [RefundService, BookingPolicyService],
    };
  }
}
