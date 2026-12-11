import type { FactoryProvider } from '@nestjs/common';
import type { Transporter } from 'nodemailer';
import { EMAIL_TRANSPORT } from './email-delivery.tokens';
import { NotificationModule } from './notification.module';

describe('NotificationModule email transport configuration', () => {
  const previousHost = process.env.SMTP_HOST;

  afterEach(() => {
    if (previousHost === undefined) delete process.env.SMTP_HOST;
    else process.env.SMTP_HOST = previousHost;
  });

  it('disables email for the reserved example.test placeholder host', () => {
    process.env.SMTP_HOST = 'smtp.example.test';
    const provider = NotificationModule.forRoot().providers?.find(
      (candidate) =>
        typeof candidate === 'object' &&
        'provide' in candidate &&
        candidate.provide === EMAIL_TRANSPORT,
    ) as FactoryProvider<Transporter | null> | undefined;

    expect(provider).toBeDefined();
    expect(provider?.useFactory()).toBeNull();
  });
});
