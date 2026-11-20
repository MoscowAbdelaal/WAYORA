import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * SMTP delivery adapter. Email failures are deliberately non-fatal to the
 * business operation that triggered the email.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  async send(message: EmailMessage): Promise<boolean> {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT || 587);
    const from = process.env.SMTP_FROM;
    const user = process.env.SMTP_USER;
    const pass = process.env.SMTP_PASS;

    if (!host || !from || !Number.isInteger(port) || port <= 0) {
      this.logger.warn('SMTP is not configured; email delivery was skipped');
      return false;
    }

    const recipient = process.env.SMTP_TEST_INBOX?.trim() || message.to;
    const transport = nodemailer.createTransport({
      host,
      port,
      secure: process.env.SMTP_SECURE === 'true' || port === 465,
      ...(user && pass ? { auth: { user, pass } } : {}),
    });

    try {
      await transport.sendMail({
        from,
        to: recipient,
        subject: message.subject,
        text: message.text,
        ...(message.html ? { html: message.html } : {}),
      });
      this.logger.log('Email delivered successfully');
      return true;
    } catch {
      // Do not log SMTP errors: provider errors can contain addresses or details.
      this.logger.error('Email delivery failed');
      return false;
    } finally {
      transport.close();
    }
  }

  async sendVerificationEmail(email: string, name: string, token: string): Promise<boolean> {
    const url = `${this.frontendUrl()}/verify-email?token=${encodeURIComponent(token)}`;
    return this.send({
      to: email,
      subject: 'Verify your WAYORA email address',
      text: `Hello ${name},\n\nVerify your email address by opening this link:\n${url}\n\nThis link expires in 24 hours. If you did not create this account, ignore this email.`,
    });
  }

  async sendPasswordResetEmail(email: string, name: string, token: string): Promise<boolean> {
    const url = `${this.frontendUrl()}/reset-password?token=${encodeURIComponent(token)}`;
    return this.send({
      to: email,
      subject: 'Reset your WAYORA password',
      text: `Hello ${name},\n\nUse this link to reset your password:\n${url}\n\nThis link expires in 30 minutes and can only be used once. If you did not request a reset, ignore this email.`,
    });
  }

  async sendModeratorInvitation(
    email: string,
    name: string,
    role: string,
    temporaryPassword: string,
  ): Promise<boolean> {
    return this.send({
      to: email,
      subject: 'Your WAYORA moderator account',
      text:
        `Hello ${name},\n\nAn administrator created a WAYORA ${role} account for you.\n` +
        `Your temporary password is: ${temporaryPassword}\n\n` +
        'Sign in through the WAYORA application and change this password when prompted.',
    });
  }

  async sendNotificationEmail(
    email: string,
    title: string,
    message: string,
  ): Promise<boolean> {
    return this.send({
      to: email,
      subject: `WAYORA: ${title}`,
      text: `${title}\n\n${message}`,
    });
  }

  private frontendUrl(): string {
    return (process.env.FRONTEND_URL || 'http://localhost:3000').replace(/\/+$/, '');
  }
}
