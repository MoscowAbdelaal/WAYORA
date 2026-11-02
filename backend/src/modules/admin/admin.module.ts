import { DynamicModule, Module, ModuleMetadata, Provider } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { AdminAccountsController } from './admin-accounts.controller';
import { AdminAccountsService } from './admin-accounts.service';
import { AdminBookingsController } from './admin-bookings.controller';
import { AdminBookingsService } from './admin-bookings.service';

@Module({})
export class AdminModule {
  static forRoot(options: AdminModuleOptions = {}): DynamicModule {
    return {
      module: AdminModule,
      imports: [
        ...(process.env.MONGODB_URI
          ? [MongooseModule.forFeature([{ name: User.name, schema: UserSchema }])]
          : []),
        ...(options.imports ?? []),
      ],
      controllers: [AdminAccountsController, AdminBookingsController],
      providers: [AdminAccountsService, AdminBookingsService, ...(options.providers ?? [])],
    };
  }
}

export interface AdminModuleOptions {
  imports?: ModuleMetadata['imports'];
  providers?: Provider[];
}
