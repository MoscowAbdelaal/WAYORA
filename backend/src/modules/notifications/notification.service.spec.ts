import { Model, Types } from 'mongoose';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { NotificationCategory, NotificationType } from './notification.constants';
import { NotificationService } from './notification.service';
import { Notification } from './schemas/notification.schema';

describe('NotificationService', () => {
  let service: NotificationService;
  let records: Array<Record<string, unknown>>;
  let notifications: Record<string, jest.Mock>;

  beforeEach(() => {
    records = [];
    notifications = {
      create: jest.fn(async (input: Record<string, unknown>) => {
        const record = {
          ...input,
          _id: new Types.ObjectId(),
          get: (key: string) => key === 'createdAt' ? new Date('2026-11-04T10:00:00.000Z') : undefined,
        };
        records.push(record);
        return record;
      }),
      find: jest.fn((filter: Record<string, unknown>) => ({
        sort: jest.fn(() => ({
          exec: jest.fn(async () => records
            .filter((record) => record.userId === filter.userId)
            .sort((left, right) => Number((right.get as (key: string) => Date)('createdAt')) -
              Number((left.get as (key: string) => Date)('createdAt')))),
        })),
      })),
      countDocuments: jest.fn(async (filter: Record<string, unknown>) =>
        records.filter((record) => record.userId === filter.userId && record.readAt === null).length),
      findOneAndUpdate: jest.fn((filter: Record<string, unknown>, update: Record<string, any>) => ({
        exec: jest.fn(async () => {
          const record = records.find((candidate) =>
            candidate._id instanceof Types.ObjectId &&
            candidate._id.toString() === filter._id &&
            candidate.userId === filter.userId,
          );
          if (record) Object.assign(record, update.$set);
          return record ?? null;
        }),
      })),
    };
    service = new NotificationService(notifications as unknown as Model<Notification>);
  });

  it('creates a typed notification with booking association and unread state', async () => {
    const result = await service.createNotification('user-1', {
      type: NotificationType.BookingConfirmation,
      category: NotificationCategory.Booking,
      title: 'Booking confirmed',
      message: 'Your booking is confirmed.',
      bookingId: 'booking-1',
    });

    expect(result).toEqual(expect.objectContaining({
      userId: 'user-1',
      type: NotificationType.BookingConfirmation,
      category: NotificationCategory.Booking,
      bookingId: 'booking-1',
      readAt: null,
    }));
    expect(records[0]).toEqual(expect.objectContaining({ userId: 'user-1', readAt: null }));
  });

  it('rejects a category that does not match the notification type', async () => {
    await expect(service.createNotification('user-1', {
      type: NotificationType.RefundUpdate,
      category: NotificationCategory.Booking,
      title: 'Refund update',
      message: 'Your refund was issued.',
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(notifications.create).not.toHaveBeenCalled();
  });

  it('lists only the requested user notifications and counts unread records', async () => {
    await service.createNotification('user-1', {
      type: NotificationType.BookingConfirmation,
      category: NotificationCategory.Booking,
      title: 'Booking confirmed',
      message: 'Confirmed.',
    });
    await service.createNotification('user-2', {
      type: NotificationType.AccountSuspension,
      category: NotificationCategory.Account,
      title: 'Account suspended',
      message: 'Suspended.',
    });

    expect(await service.listForUser('user-1')).toHaveLength(1);
    expect(await service.getUnreadCount('user-1')).toEqual({ count: 1 });
  });

  it('returns an empty list when the requested user has no notifications', async () => {
    await service.createNotification('another-user', {
      type: NotificationType.AccountSuspension,
      category: NotificationCategory.Account,
      title: 'Account suspended',
      message: 'Suspended.',
    });

    await expect(service.listForUser('user-with-no-notifications')).resolves.toEqual([]);
  });

  it('delivers an email after persisting an in-app notification', async () => {
    const users = {
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({ email: 'user@example.test' }),
          }),
        }),
      }),
    };
    const emailDelivery = { sendNotification: jest.fn().mockResolvedValue(true) };
    service = new NotificationService(
      notifications as unknown as Model<Notification>,
      users as any,
      emailDelivery as any,
    );

    await service.createNotification('user-1', {
      type: NotificationType.BookingConfirmation,
      category: NotificationCategory.Booking,
      title: 'Booking confirmed',
      message: 'Confirmed.',
    });

    expect(emailDelivery.sendNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', title: 'Booking confirmed' }),
      'user@example.test',
    );
  });

  it('marks a notification as read only when it belongs to the user', async () => {
    const notification = await service.createNotification('user-1', {
      type: NotificationType.FlightScheduleChange,
      category: NotificationCategory.Flight,
      title: 'Schedule changed',
      message: 'Your flight time changed.',
      eventId: 'flight-event-1',
    });

    const updated = await service.markAsRead(notification.id, 'user-1');
    expect(updated.readAt).toEqual(expect.any(Date));
    await expect(service.markAsRead(notification.id, 'user-2')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.markAsRead('not-an-id', 'user-1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
