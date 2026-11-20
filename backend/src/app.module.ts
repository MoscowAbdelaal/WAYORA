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
  FLIGHT_CANCELLATION_HANDLER,
  FLIGHT_SEAT_HOLD_RELEASER,
} from './modules/flights/flight-booking-integration';
import { FlightBookingsModule } from './modules/flight-bookings/flight-bookings.module';
import { FlightBookingCancellationService } from './modules/flight-bookings/flight-booking-cancellation.service';
import { FlightSeatHoldService } from './modules/flight-bookings/flight-seat-hold.service';
import { AirlinesModule } from './modules/airlines/airlines.module';
import { HotelsModule } from './modules/hotels/hotels.module';
import { NotificationModule } from './modules/notifications/notification.module';
import { BlogModule } from './modules/blog/blog.module';
import { ItinerariesModule } from './itineraries/itineraries.module';
import { PlatformCurrencyModule } from './common/currency/platform-currency.module';

// Load environment settings before factories decide whether to register database models.
const configModule = ConfigModule.forRoot({
  isGlobal: true,
  load: [configuration],
  envFilePath: ['.env.local', '.env', 'backend/.env'],
});
// Reuse one dynamic module instance so itinerary searches share the booking guard.
const hotelsModule = HotelsModule.forRoot();

@Module({
  imports: [
    configModule,
    DatabaseModule.forRoot(),
    // Periodic jobs, e.g. the FLT-30 flight departure job.
    ScheduleModule.forRoot(),
    PlatformCurrencyModule.forRoot(),
    AuthModule.forRoot(),
    AuthorizationModule,
    AdminModule.forRoot(),
    MediaModule.forRoot(),
    FlightsModule.forRoot({
      imports: [FlightBookingsModule.forRoot()],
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
      ],
    }),
    AirlinesModule.forRoot(),
    hotelsModule,
    NotificationModule.forRoot(),
    BlogModule.forRoot(),
    ItinerariesModule.forRoot(hotelsModule),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
