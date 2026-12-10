import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { EmailDeliveryService } from './email-delivery.service';
import {
  NOTIFICATION_CATEGORY_BY_TYPE,
  NotificationCategory,
  NotificationType,
} from './notification.constants';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { Notification, NotificationDocument } from './schemas/notification.schema';

export interface NotificationListItem {
  id: string;
  userId: string;
  type: NotificationType;
  category: NotificationCategory;
  title: string;
  message: string;
  eventId?: string;
  bookingId?: string;
  readAt: Date | null;
  createdAt?: Date;
}

@Injectable()
export class NotificationService {
  constructor(
    @Optional() @InjectModel(Notification.name) private readonly notifications?: Model<Notification>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() private readonly emailDelivery?: EmailDeliveryService,
  ) {}

  async createNotification(userId: string, input: CreateNotificationDto): Promise<NotificationListItem> {
    const notifications = this.requirePersistence();
    const category = NOTIFICATION_CATEGORY_BY_TYPE[input.type];
    if (input.category !== category) {
      throw new BadRequestException('Notification category does not match its type');
    }
    const notification = await notifications.create({
      ...input,
      userId,
      readAt: null,
    });
    const response = this.toResponse(notification);
    await this.deliverEmail(userId, response);
    return response;
  }

  /** Stable event identity for a worker that can be retried after making the notification visible. */
  async createNotificationOnce(userId: string, input: CreateNotificationDto & { eventId: string }): Promise<void> {
    if (input.category !== NOTIFICATION_CATEGORY_BY_TYPE[input.type]) {
      throw new BadRequestException('Notification category does not match its type');
    }
    const digest = createHash('sha256').update(JSON.stringify([userId, input.type, input.eventId])).digest('hex');
    const result = await this.requirePersistence().updateOne(
      { _id: new Types.ObjectId(digest.slice(0, 24)) },
      { $setOnInsert: { ...input, userId, readAt: null } },
      { upsert: true, timestamps: { updatedAt: false } },
    ).exec();
    if (result.upsertedCount > 0) {
      await this.deliverEmail(userId, {
        id: '',
        userId,
        type: input.type,
        category: input.category,
        title: input.title,
        message: input.message,
        ...(input.eventId ? { eventId: input.eventId } : {}),
        ...(input.bookingId ? { bookingId: input.bookingId } : {}),
        readAt: null,
      });
    }
  }

  async listForUser(userId: string): Promise<NotificationListItem[]> {
    const notifications = this.requirePersistence();
    const records = await notifications.find({ userId }).sort({ createdAt: -1 }).exec();
    return records.map((notification) => this.toResponse(notification));
  }

  async getUnreadCount(userId: string): Promise<{ count: number }> {
    const notifications = this.requirePersistence();
    const count = await notifications.countDocuments({ userId, readAt: null });
    return { count };
  }

  async markAsRead(notificationId: string, userId: string): Promise<NotificationListItem> {
    const notifications = this.requirePersistence();
    if (!Types.ObjectId.isValid(notificationId)) {
      throw new NotFoundException('Notification not found');
    }

    const notification = await notifications.findOneAndUpdate(
      { _id: notificationId, userId },
      { $set: { readAt: new Date() } },
      { returnDocument: 'after' },
    ).exec();
    if (!notification) throw new NotFoundException('Notification not found');
    return this.toResponse(notification);
  }

  private requirePersistence(): Model<Notification> {
    if (!this.notifications) {
      throw new ServiceUnavailableException(
        'Notifications are unavailable because the database is not configured',
      );
    }
    return this.notifications;
  }

  private async deliverEmail(userId: string, notification: NotificationListItem): Promise<void> {
    if (!this.emailDelivery || !this.users) return;
    const recipient = await this.users.findById(userId).select('email').lean().exec();
    if (recipient?.email) await this.emailDelivery.sendNotification(notification, recipient.email);
  }

  private toResponse(notification: NotificationDocument): NotificationListItem {
    return {
      id: notification._id?.toString() ?? '',
      userId: notification.userId,
      type: notification.type,
      category: notification.category,
      title: notification.title,
      message: notification.message,
      ...(notification.eventId ? { eventId: notification.eventId } : {}),
      ...(notification.bookingId ? { bookingId: notification.bookingId } : {}),
      readAt: notification.readAt ?? null,
      ...(notification.get?.('createdAt') ? { createdAt: notification.get('createdAt') } : {}),
    };
  }
}
