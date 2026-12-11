import { DynamicModule, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../auth/schemas/user.schema';
import { createTransport } from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';
import { Notification, NotificationSchema } from './schemas/notification.schema';
import { EmailDeliveryService } from './email-delivery.service';
import { EMAIL_TRANSPORT } from './email-delivery.tokens';

@Module({})
export class NotificationModule {
  static forRoot(): DynamicModule {
    return {
      module: NotificationModule,
      imports: process.env.MONGODB_URI
        ? [MongooseModule.forFeature([
            { name: Notification.name, schema: NotificationSchema },
            { name: User.name, schema: UserSchema },
          ])]
        : [],
      controllers: [NotificationController],
      providers: [
        {
          provide: EMAIL_TRANSPORT,
          useFactory: (): Transporter | null => createSmtpTransport(),
        },
        EmailDeliveryService,
        NotificationService,
      ],
      exports: [NotificationService, EmailDeliveryService],
    };
  }
}

function createSmtpTransport(): Transporter | null {
  const host = process.env.SMTP_HOST?.trim();
  const normalizedHost = host?.toLowerCase().replace(/\.$/, '');
  if (
    !host ||
    normalizedHost === 'example.test' ||
    normalizedHost?.endsWith('.example.test')
  )
    return null;

  const port = Number.parseInt(process.env.SMTP_PORT || '587', 10);
  return createTransport({
    host,
    port: Number.isFinite(port) ? port : 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER && process.env.SMTP_PASSWORD
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
      : undefined,
  });
}
