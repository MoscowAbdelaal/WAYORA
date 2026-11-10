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
import { BlogModule } from './modules/blog/blog.module';
import { ItinerariesModule } from './itineraries/itineraries.module';
import { PlatformCurrencyModule } from './common/currency/platform-currency.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      envFilePath: ['.env.local', '.env', 'backend/.env'],
    }),
    DatabaseModule.forRoot(),
    PlatformCurrencyModule.forRoot(),
    AuthModule.forRoot(),
    AuthorizationModule,
    AdminModule.forRoot(),
    MediaModule.forRoot(),
    FlightsModule.forRoot(),
    AirlinesModule.forRoot(),
    NotificationModule.forRoot(),
    BlogModule.forRoot(),
    ItinerariesModule.forRoot(),
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
