import { DynamicModule, Module, ModuleMetadata, Provider } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { AdminAccountsController } from './admin-accounts.controller';
import { AdminAccountsService } from './admin-accounts.service';
import { AdminBookingsController } from './admin-bookings.controller';
import { AdminBookingsService } from './admin-bookings.service';
import { AdminModeratorsController } from './admin-moderators.controller';
import { AdminModeratorsService } from './admin-moderators.service';
import { AdminPasswordResetController } from './admin-password-reset.controller';
import { AdminPasswordResetService } from './admin-password-reset.service';

@Module({})
export class AdminModule {
  static forRoot(options: AdminModuleOptions = {}): DynamicModule {
    return {
      module: AdminModule,
      imports: [
        ...(process.env.MONGODB_URI
          ? [MongooseModule.forFeature([
              { name: User.name, schema: UserSchema },
              { name: Airline.name, schema: AirlineSchema },
            ])]
          : []),
        ...(options.imports ?? []),
      ],
      controllers: [
        AdminAccountsController,
        AdminBookingsController,
        AdminModeratorsController,
        AdminPasswordResetController,
      ],
      providers: [
        AdminAccountsService,
        AdminBookingsService,
        AdminModeratorsService,
        AdminPasswordResetService,
        ...(options.providers ?? []),
      ],
    };
  }
}

export interface AdminModuleOptions {
  imports?: ModuleMetadata['imports'];
  providers?: Provider[];
}
