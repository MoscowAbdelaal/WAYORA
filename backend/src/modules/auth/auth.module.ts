import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthController } from './auth.controller';
import { AccessTokenGuard } from './access-token.guard';
import { AuthSession, AuthSessionSchema } from './schemas/auth-session.schema';
import { AuthSessionService } from './auth-session.service';
import { AuthService } from './auth.service';
import { User, UserSchema } from './schemas/user.schema';
import { UserProfileController } from '../users/user-profile.controller';
import { UserProfileService } from '../users/user-profile.service';
import { AccountDeactivationService } from '../users/account-deactivation.service';
import { Country, CountrySchema } from '../../common/reference/country.schema';
import { NotificationModule } from '../notifications/notification.module';
import { AccountDeactivationBookingChecker } from '../users/account-deactivation-booking-checker';
import { UPCOMING_CONFIRMED_BOOKING_CHECKER } from '../users/deactivation-integration';

@Module({})
export class AuthModule {
  static forRoot(bookingModules: DynamicModule[] = []): DynamicModule {
    const imports = process.env.MONGODB_URI
      ? [
          MongooseModule.forFeature([
            { name: User.name, schema: UserSchema },
            { name: AuthSession.name, schema: AuthSessionSchema },
            { name: Country.name, schema: CountrySchema },
          ]),
        ]
      : [];

    return {
      module: AuthModule,
      global: true,
      imports: [...imports, NotificationModule.forRoot(), ...bookingModules],
      controllers: [AuthController, UserProfileController],
      providers: [
        AuthService,
        AuthSessionService,
        AccessTokenGuard,
        UserProfileService,
        AccountDeactivationService,
        AccountDeactivationBookingChecker,
        {
          provide: UPCOMING_CONFIRMED_BOOKING_CHECKER,
          useExisting: AccountDeactivationBookingChecker,
        },
      ],
      exports: [AccessTokenGuard, AuthSessionService],
    };
  }
}
