import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { Notification, NotificationSchema } from './schemas/notification.schema';

@Module({})
export class NotificationModule {
  static forRoot(): DynamicModule {
    return {
      module: NotificationModule,
      imports: process.env.MONGODB_URI
        ? [MongooseModule.forFeature([{ name: Notification.name, schema: NotificationSchema }])]
        : [],
      controllers: [NotificationController],
      providers: [NotificationService],
      exports: [NotificationService],
    };
  }
}
