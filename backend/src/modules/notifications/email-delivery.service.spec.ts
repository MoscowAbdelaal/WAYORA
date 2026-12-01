import type { Transporter } from 'nodemailer';
import { EmailDeliveryService } from './email-delivery.service';
import { NotificationCategory, NotificationType } from './notification.constants';

describe('EmailDeliveryService', () => {
  const notification = {
    id: 'notification-1',
    userId: 'user-1',
    type: NotificationType.BookingConfirmation,
    category: NotificationCategory.Booking,
    title: 'Booking confirmed',
    message: 'Your booking is confirmed.',
    readAt: null,
  };

  afterEach(() => {
    delete process.env.SMTP_TEST_INBOX;
    delete process.env.SMTP_FROM;
  });

  it('sends notifications and redirects local mail to the configured test inbox', async () => {
    process.env.SMTP_TEST_INBOX = 'test-inbox@example.test';
    process.env.SMTP_FROM = 'WAYORA <no-reply@example.test>';
    const sendMail = jest.fn().mockResolvedValue({ messageId: 'message-1' });
    const service = new EmailDeliveryService({ sendMail } as unknown as Transporter);

    await expect(service.sendNotification(notification, 'user@example.test')).resolves.toBe(true);
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({
      to: 'test-inbox@example.test',
      from: 'WAYORA <no-reply@example.test>',
      subject: 'Booking confirmed',
    }));
  });

  it('swallows SMTP failures and returns false', async () => {
    const service = new EmailDeliveryService({
      sendMail: jest.fn().mockRejectedValue(new Error('connection refused')),
    } as unknown as Transporter);

    await expect(service.sendModeratorInvitation({
      to: 'moderator@example.test', name: 'Amina', temporaryPassword: 'TempPass2026',
    })).resolves.toBe(false);
  });

  it('does nothing when SMTP is not configured', async () => {
    const service = new EmailDeliveryService(null);
    await expect(service.sendNotification(notification, 'user@example.test')).resolves.toBe(false);
  });
});
