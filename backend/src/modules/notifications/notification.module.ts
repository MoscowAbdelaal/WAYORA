import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { Notification, NotificationSchema } from './schemas/notification.schema';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { EmailModule } from '../email/email.module';

@Module({})
export class NotificationModule {
  static forRoot(): DynamicModule {
    return {
      module: NotificationModule,
      imports: [
        EmailModule,
        ...(process.env.MONGODB_URI
          ? [MongooseModule.forFeature([
              { name: Notification.name, schema: NotificationSchema },
              { name: User.name, schema: UserSchema },
            ])]
          : []),
      ],
      controllers: [NotificationController],
      providers: [NotificationService],
      exports: [NotificationService],
    };
  }
}
