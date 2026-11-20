import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Model, Types } from 'mongoose';
import {
  NOTIFICATION_CATEGORY_BY_TYPE,
  NotificationCategory,
  NotificationType,
} from './notification.constants';
import { CreateNotificationDto } from './dto/create-notification.dto';
import { Notification, NotificationDocument } from './schemas/notification.schema';
import { User } from '../auth/schemas/user.schema';
import { EmailService } from '../email/email.service';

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
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    @Optional() @InjectModel(Notification.name) private readonly notifications?: Model<Notification>,
    @Optional() @InjectModel(User.name) private readonly users?: Model<User>,
    @Optional() private readonly emailService?: EmailService,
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

    // In-app persistence succeeds independently; email delivery is best-effort.
    await this.sendEmailCopy(userId, notification);
    return this.toResponse(notification);
  }

  /** Stable event identity for a worker that can be retried after making the notification visible. */
  async createNotificationOnce(userId: string, input: CreateNotificationDto & { eventId: string }): Promise<void> {
    if (input.category !== NOTIFICATION_CATEGORY_BY_TYPE[input.type]) {
      throw new BadRequestException('Notification category does not match its type');
    }
    const digest = createHash('sha256').update(JSON.stringify([userId, input.type, input.eventId])).digest('hex');
    await this.requirePersistence().updateOne(
      { _id: new Types.ObjectId(digest.slice(0, 24)) },
      { $setOnInsert: { ...input, userId, readAt: null } },
      { upsert: true, timestamps: { updatedAt: false } },
    ).exec();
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
      { new: true },
    ).exec();
    if (!notification) throw new NotFoundException('Notification not found');
    return this.toResponse(notification);
  }

  private async sendEmailCopy(userId: string, notification: NotificationDocument): Promise<void> {
    if (!this.users || !this.emailService) return;
    try {
      const user = await this.users.findById(userId).select('email');
      if (user?.email) {
        await this.emailService.sendNotificationEmail(
          user.email,
          notification.title,
          notification.message,
        );
      }
    } catch {
      this.logger.warn('Could not prepare notification email; in-app notification remains available');
    }
  }

  private requirePersistence(): Model<Notification> {
    if (!this.notifications) {
      throw new ServiceUnavailableException(
        'Notifications are unavailable because the database is not configured',
      );
    }
    return this.notifications;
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
