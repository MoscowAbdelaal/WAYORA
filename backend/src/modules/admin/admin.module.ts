import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { AdminAccountsController } from './admin-accounts.controller';
import { AdminAccountsService } from './admin-accounts.service';

@Module({})
export class AdminModule {
  static forRoot(): DynamicModule {
    return {
      module: AdminModule,
      imports: process.env.MONGODB_URI
        ? [MongooseModule.forFeature([{ name: User.name, schema: UserSchema }])]
        : [],
      controllers: [AdminAccountsController],
      providers: [AdminAccountsService],
    };
  }
}
