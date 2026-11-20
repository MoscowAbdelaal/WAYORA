import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import configuration from './config/configuration';
import { DatabaseModule } from './database/database.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './modules/auth/auth.module';
import { AuthorizationModule } from './modules/authorization/authorization.module';
import { AdminModule } from './modules/admin/admin.module';
import { MediaModule } from './modules/media/media.module';
import { FlightsModule } from './modules/flights/flights.module';
import { AirlinesModule } from './modules/airlines/airlines.module';
import { NotificationModule } from './modules/notifications/notification.module';
import { HotelsModule } from './modules/hotels/hotels.module';
import { ItinerariesModule } from './modules/itineraries/itineraries.module';
import { FavouritesModule } from './modules/favourites/favourites.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: ['.env.local', '.env'],
    }),
    DatabaseModule.forRoot(),
    AuthModule.forRoot(),
    AuthorizationModule,
    AdminModule.forRoot(),
    MediaModule.forRoot(),
    FlightsModule.forRoot(),
    AirlinesModule.forRoot(),
    NotificationModule.forRoot(),
    FavouritesModule.forRoot(),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
