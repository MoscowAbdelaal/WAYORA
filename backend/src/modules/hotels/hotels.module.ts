import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { City, CitySchema } from '../../common/reference/city.schema';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { MediaModule } from '../media/media.module';
import { NotificationModule } from '../notifications/notification.module';
import { PolicyAcceptance, PolicyAcceptanceSchema } from '../payments/schemas/policy-acceptance.schema';
import { Payment, PaymentSchema } from '../payments/schemas/payment.schema';
import { Refund, RefundSchema } from '../payments/schemas/refund.schema';
import { RefundService } from '../payments/refund.service';
import { HotelsController } from './hotels.controller';
import { HotelCancellationPolicyService } from './hotel-cancellation-policy.service';
import { HotelSearchController } from './hotel-search.controller';
import { HOTEL_SEARCH_CLOCK, HotelSearchService } from './hotel-search.service';
import { HotelAvailableRoomsService } from './hotel-available-rooms.service';
import { HotelReservationController } from '../hotel-bookings/hotel-reservation.controller';
import { HotelReservationGuard, hotelReservationGuardProvider } from '../hotel-bookings/hotel-reservation.guard';
import { HotelReservationConfirmationService } from '../hotel-bookings/hotel-reservation-confirmation.service';
import { HotelModeratorReservationService } from '../hotel-bookings/hotel-moderator-reservation.service';
import { HotelReservationCompletionService } from '../hotel-bookings/hotel-reservation-completion.service';
import { HotelReservationReadService } from '../hotel-bookings/hotel-reservation-read.service';
import { HotelReservationAdminReadAdapter } from '../hotel-bookings/hotel-reservation-admin-read.adapter';
import { HotelReservationHoldService } from '../hotel-bookings/hotel-reservation-hold.service';
import { HotelReviewController } from '../hotel-bookings/hotel-review.controller';
import { HotelReviewService } from '../hotel-bookings/hotel-review.service';
import { HotelReservationService } from '../hotel-bookings/hotel-reservation.service';
import { HotelReservation, HotelReservationSchema } from '../hotel-bookings/schemas/hotel-reservation.schema';
import { HotelsService } from './hotels.service';
import { HotelRoomsService } from './hotel-rooms.service';
import { HotelRoom, HotelRoomSchema } from './schemas/hotel-room.schema';
import { HotelReview, HotelReviewSchema } from './schemas/hotel-review.schema';
import { Hotel, HotelSchema } from './schemas/hotel.schema';
import { HOTEL_ROOM_AVAILABILITY } from './hotel-room-availability';
import { HOTEL_ROOM_STATUS_RESERVATIONS } from './hotel-room-status';

@Module({})
export class HotelsModule {
  static forRoot(): DynamicModule {
    return {
      module: HotelsModule,
      imports: [
        MediaModule.forRoot(),
        NotificationModule.forRoot(),
        ...(process.env.MONGODB_URI
          ? [
              MongooseModule.forFeature([
                { name: Hotel.name, schema: HotelSchema },
                { name: HotelRoom.name, schema: HotelRoomSchema },
                { name: HotelReview.name, schema: HotelReviewSchema },
                { name: User.name, schema: UserSchema },
                { name: City.name, schema: CitySchema },
                { name: Country.name, schema: CountrySchema },
                { name: HotelReservation.name, schema: HotelReservationSchema },
                { name: PolicyAcceptance.name, schema: PolicyAcceptanceSchema },
                { name: Payment.name, schema: PaymentSchema },
                { name: Refund.name, schema: RefundSchema },
              ]),
            ]
          : []),
      ],
      controllers: [HotelSearchController, HotelsController, HotelReservationController, HotelReviewController],
      providers: [
        HotelsService,
        HotelReservationGuard,
        hotelReservationGuardProvider,
        { provide: HOTEL_ROOM_STATUS_RESERVATIONS, useExisting: HotelReservationGuard },
        HotelRoomsService,
        HotelCancellationPolicyService,
        HotelSearchService,
        HotelAvailableRoomsService,
        HotelReservationService,
        HotelReservationHoldService,
        HotelReservationCompletionService,
        HotelReservationConfirmationService,
        HotelReservationReadService,
        HotelReservationAdminReadAdapter,
        RefundService,
        HotelModeratorReservationService,
        HotelReviewService,
        { provide: HOTEL_ROOM_AVAILABILITY, useExisting: HotelRoomsService },
        { provide: HOTEL_SEARCH_CLOCK, useValue: () => new Date() },
      ],
      exports: [HotelsService, HotelRoomsService, HotelCancellationPolicyService, HotelSearchService, HotelAvailableRoomsService, HotelReservationService, HotelReservationGuard, HotelReservationHoldService, HotelReservationCompletionService, HotelReservationConfirmationService, HotelReservationReadService, HotelReservationAdminReadAdapter, HotelModeratorReservationService, HotelReviewService],
    };
  }
}
