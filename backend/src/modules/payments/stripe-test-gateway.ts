import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';

@Injectable()
export class StripeTestGateway {
  private readonly stripe?: Stripe;
  private readonly webhookSecret?: string;

  constructor(config: ConfigService) {
    const secret = config.get<string>('stripe.secretKey');
    const webhookSecret = config.get<string>('stripe.webhookSecret');
    if (secret && /^sk_test_[a-zA-Z0-9]+$/.test(secret)) {
      this.stripe = new Stripe(secret, {
        timeout: 15_000,
        maxNetworkRetries: 2,
      });
    }
    if (webhookSecret && /^whsec_[a-zA-Z0-9]+$/.test(webhookSecret)) {
      this.webhookSecret = webhookSecret;
    }
  }

  get enabled(): boolean {
    return Boolean(this.stripe && this.webhookSecret);
  }

  get client(): Stripe {
    if (!this.stripe || !this.webhookSecret) {
      throw new ServiceUnavailableException(
        'Stripe test payments are not configured',
      );
    }
    return this.stripe;
  }

  verify(
    rawBody: Buffer | undefined,
    signature: string | undefined,
  ): Stripe.Event {
    const stripe = this.client;
    if (!rawBody || !signature)
      throw new BadRequestException('Missing Stripe webhook signature or body');
    let event: Stripe.Event;
    try {
      event = stripe.webhooks.constructEvent(
        rawBody,
        signature,
        this.webhookSecret!,
      );
    } catch {
      throw new BadRequestException(
        'Invalid Stripe webhook signature or payload',
      );
    }
    if (event.livemode !== false)
      throw new BadRequestException('Stripe test-mode events are required');
    return event;
  }
}
