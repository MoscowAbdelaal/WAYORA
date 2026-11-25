import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { Transporter } from 'nodemailer';
import { EMAIL_TRANSPORT } from './email-delivery.tokens';
import type { NotificationListItem } from './notification.service';

export interface ModeratorInvitationEmail {
  to: string;
  name: string;
  temporaryPassword: string;
}

@Injectable()
export class EmailDeliveryService {
  private readonly logger = new Logger(EmailDeliveryService.name);

  constructor(
    @Optional() @Inject(EMAIL_TRANSPORT) private readonly transport?: Transporter | null,
  ) {}

  async sendNotification(notification: NotificationListItem, recipientEmail: string): Promise<boolean> {
    return this.send({
      to: recipientEmail,
      subject: notification.title,
      text: `${notification.message}\n\nNotification type: ${notification.type}`,
    });
  }

  async sendModeratorInvitation(input: ModeratorInvitationEmail): Promise<boolean> {
    return this.send({
      to: input.to,
      subject: 'Your WAYORA moderator invitation',
      text: [
        `Hello ${input.name},`,
        '',
        'An administrator created a WAYORA moderator account for you.',
        `Email: ${input.to}`,
        `Temporary password: ${input.temporaryPassword}`,
        '',
        'Sign in and change this temporary password when prompted.',
      ].join('\n'),
    });
  }

  async sendPasswordReset(to: string, name: string, link: string): Promise<boolean> {
    return this.send({
      to,
      subject: 'Reset your WAYORA password',
      text: [`Hello ${name},`, '', 'Reset your WAYORA password by opening this link:', link, '', 'This link expires in 30 minutes. If you did not request this, you can ignore this email.'].join('\n'),
    });
  }

  async sendEmailVerification(to: string, name: string, link: string): Promise<boolean> {
    return this.send({
      to,
      subject: 'Verify your WAYORA email address',
      text: [`Hello ${name},`, '', 'Verify your WAYORA email address by opening this link:', link, '', 'This link expires in 24 hours.'].join('\n'),
    });
  }

  private async send(message: { to: string; subject: string; text: string }): Promise<boolean> {
    if (!this.transport) {
      this.logger.debug('SMTP is not configured; email delivery is disabled');
      return false;
    }

    try {
      const testInbox = process.env.SMTP_TEST_INBOX?.trim();
      await this.transport.sendMail({
        ...message,
        from: process.env.SMTP_FROM?.trim() || undefined,
        to: testInbox || message.to,
      });
      this.logger.log(`Email delivered for ${message.subject}`);
      return true;
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown SMTP error';
      this.logger.warn(`Email delivery failed for ${message.subject}: ${reason}`);
      return false;
    }
  }
}