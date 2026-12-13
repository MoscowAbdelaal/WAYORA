import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Airport, AirportSchema } from '../../common/reference/airport.schema';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import {
  FlightBooking,
  FlightBookingSchema,
} from '../flight-bookings/schemas/flight-booking.schema';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { AirportReferenceService } from '../flights/airport-reference.service';
import { FlightCancellationPolicyService } from '../flights/flight-cancellation-policy.service';
import {
  FlightSeatAssignment,
  FlightSeatAssignmentSchema,
} from '../flights/schemas/flight-seat-assignment.schema';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { HotelReservationConfirmationService } from '../hotel-bookings/hotel-reservation-confirmation.service';
import {
  HotelReservation,
  HotelReservationSchema,
} from '../hotel-bookings/schemas/hotel-reservation.schema';
import {
  HotelRoom,
  HotelRoomSchema,
} from '../hotels/schemas/hotel-room.schema';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { NotificationModule } from '../notifications/notification.module';
import { BookingPoliciesController } from './booking-policies.controller';
import { BookingPolicyService } from './booking-policy.service';
import { HotelProviderCancellationController, PaidBookingCancellationController } from './paid-booking-cancellation.controller';
import { PaidBookingCancellationService } from './paid-booking-cancellation.service';
import { RefundService } from './refund.service';
import { PaymentBookingService } from './payment-booking.service';
import { PaymentService } from './payment.service';
import { PaymentsController, RefundsController } from './payments.controller';
import { RefundExecutionService } from './refund-execution.service';
import { Payment, PaymentSchema } from './schemas/payment.schema';
import { StripeTestGateway } from './stripe-test-gateway';
import {
  PolicyAcceptance,
  PolicyAcceptanceSchema,
} from './schemas/policy-acceptance.schema';
import { Refund, RefundSchema } from './schemas/refund.schema';
import { FlightBookingChange, FlightBookingChangeSchema } from './schemas/flight-booking-change.schema';
import { FlightBookingChangeService } from './flight-booking-change.service';
import { RefundIndexMigration } from './refund-index-migration';

@Module({})
export class PaymentsModule {
  static forRoot(): DynamicModule {
    return {
      module: PaymentsModule,
      imports: [
        NotificationModule.forRoot(),
        ...(process.env.MONGODB_URI
          ? [
              MongooseModule.forFeature([
                { name: Refund.name, schema: RefundSchema },
                { name: FlightBooking.name, schema: FlightBookingSchema },
                { name: Flight.name, schema: FlightSchema },
                { name: Airport.name, schema: AirportSchema },
                {
                  name: FlightSeatAssignment.name,
                  schema: FlightSeatAssignmentSchema,
                },
                { name: Airline.name, schema: AirlineSchema },
                { name: Hotel.name, schema: HotelSchema },
                { name: HotelReservation.name, schema: HotelReservationSchema },
                { name: HotelRoom.name, schema: HotelRoomSchema },
                { name: Payment.name, schema: PaymentSchema },
                { name: PolicyAcceptance.name, schema: PolicyAcceptanceSchema },
                { name: FlightBookingChange.name, schema: FlightBookingChangeSchema },
              ]),
            ]
          : []),
      ],
      controllers: [
        BookingPoliciesController,
        PaidBookingCancellationController,
        HotelProviderCancellationController,
        PaymentsController,
        RefundsController,
      ],
      providers: [
        RefundService,
        BookingPolicyService,
        AirportReferenceService,
        FlightCancellationPolicyService,
        PaidBookingCancellationService,
        FlightInventoryService,
        HotelReservationConfirmationService,
        StripeTestGateway,
        PaymentBookingService,
        PaymentService,
        RefundExecutionService,
        FlightBookingChangeService,
        RefundIndexMigration,
      ],
      exports: [RefundService, BookingPolicyService, FlightBookingChangeService],
    };
  }
}
