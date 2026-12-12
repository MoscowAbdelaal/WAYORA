import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import configuration from './config/configuration';
import { DatabaseModule } from './database/database.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { AuthorizationModule } from './modules/authorization/authorization.module';
import { AdminModule } from './modules/admin/admin.module';
import { MediaModule } from './modules/media/media.module';
import { FlightsModule } from './modules/flights/flights.module';
import {
  FLIGHT_BOOKING_NOTIFICATION_SOURCE,
  FLIGHT_BOOKING_EDIT_GUARD,
  FLIGHT_CANCELLATION_HANDLER,
  FLIGHT_SEAT_HOLD_RELEASER,
} from './modules/flights/flight-booking-integration';
import { FlightBookingsModule } from './modules/flight-bookings/flight-bookings.module';
import { FlightBookingCancellationService } from './modules/flight-bookings/flight-booking-cancellation.service';
import { FlightBookingAdminReadAdapter } from './modules/flight-bookings/flight-booking-admin-read.adapter';
import { FlightSeatHoldService } from './modules/flight-bookings/flight-seat-hold.service';
import { AirlinesModule } from './modules/airlines/airlines.module';
import { HotelsModule } from './modules/hotels/hotels.module';
import { HotelReservationAdminReadAdapter } from './modules/hotel-bookings/hotel-reservation-admin-read.adapter';
import { FLIGHT_BOOKING_READ_REPOSITORY, HOTEL_RESERVATION_READ_REPOSITORY } from './modules/admin/booking-read-repository';
import { NotificationModule } from './modules/notifications/notification.module';
import { BlogModule } from './modules/blog/blog.module';
import { ReportsModule } from './modules/reports/reports.module';
import { ItinerariesModule } from './itineraries/itineraries.module';
import { PlatformCurrencyModule } from './common/currency/platform-currency.module';
import { ReferenceDataModule } from './modules/reference-data/reference-data.module';

// Load environment settings before factories decide whether to register database models.
const configModule = ConfigModule.forRoot({
  isGlobal: true,
  load: [configuration],
  envFilePath: ['.env.local', '.env', 'backend/.env'],
});
// Reuse one dynamic module instance so itinerary searches share the booking guard.
const hotelsModule = HotelsModule.forRoot();
const flightBookingsModule = FlightBookingsModule.forRoot();
const flightsModule = FlightsModule.forRoot({
  imports: [flightBookingsModule],
  providers: [
    {
      provide: FLIGHT_CANCELLATION_HANDLER,
      useExisting: FlightBookingCancellationService,
    },
    {
      provide: FLIGHT_SEAT_HOLD_RELEASER,
      useExisting: FlightSeatHoldService,
    },
    {
      provide: FLIGHT_BOOKING_NOTIFICATION_SOURCE,
      useExisting: FlightSeatHoldService,
    },
    {
      provide: FLIGHT_BOOKING_EDIT_GUARD,
      useExisting: FlightSeatHoldService,
    },
  ],
});

@Module({
  imports: [
    configModule,
    DatabaseModule.forRoot(),
    // Periodic jobs, e.g. the FLT-30 flight departure job.
    ScheduleModule.forRoot(),
    PlatformCurrencyModule.forRoot(),
    ReferenceDataModule.forRoot(),
    AuthModule.forRoot([flightsModule, hotelsModule]),
    AuthorizationModule,
    AdminModule.forRoot({
      imports: [flightsModule, hotelsModule],
      providers: [
        { provide: FLIGHT_BOOKING_READ_REPOSITORY, useExisting: FlightBookingAdminReadAdapter },
        { provide: HOTEL_RESERVATION_READ_REPOSITORY, useExisting: HotelReservationAdminReadAdapter },
      ],
    }),
    MediaModule.forRoot(),
    flightsModule,
    AirlinesModule.forRoot(),
    hotelsModule,
    NotificationModule.forRoot(),
    BlogModule.forRoot(),
    ReportsModule.forRoot(),
    ItinerariesModule.forRoot(hotelsModule, flightsModule),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
