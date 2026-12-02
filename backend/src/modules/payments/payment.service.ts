import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import type Stripe from 'stripe';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { UserRole } from '../auth/schemas/user.schema';
import type { AccessActor } from '../authorization/resource-access.policy';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { BookingPolicyService } from './booking-policy.service';
import { PolicyBookingType } from './dto/booking-policies.dto';
import type {
  PaymentCheckoutDto,
  PaymentViewDto,
  StartPaymentDto,
} from './dto/payment.dto';
import {
  PaymentBookingService,
  PaymentInventoryUnavailable,
} from './payment-booking.service';
import { RefundBookingType, RefundReason } from './refund-status';
import { RefundService } from './refund.service';
import {
  Payment,
  PaymentDocument,
  PaymentStatus,
} from './schemas/payment.schema';
import { StripeTestGateway } from './stripe-test-gateway';
import { FlightBookingChangeService } from './flight-booking-change.service';

const PAYABLE = [PaymentStatus.Pending, PaymentStatus.Failed];
const INTENT_REPLAY_MS = 23 * 60 * 60 * 1000;

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);

  constructor(
    private readonly stripe: StripeTestGateway,
    private readonly bookings: PaymentBookingService,
    private readonly policies: BookingPolicyService,
    private readonly currency: PlatformCurrencyService,
    private readonly refunds: RefundService,
    private readonly changes: FlightBookingChangeService,
    @Optional()
    @InjectModel(Payment.name)
    private readonly payments?: Model<Payment>,
  ) {}

  async start(
    actor: AccessActor,
    input: StartPaymentDto,
  ): Promise<PaymentCheckoutDto> {
    const bookingId = new Types.ObjectId(input.bookingId);
    const booking = await this.requireOpenHold(
      actor,
      input.bookingType,
      bookingId,
    );
    const receipt = await this.policies.assertAcceptedForPayment(
      actor,
      input.bookingType,
      input.bookingId,
    );
    const { value, currency } = booking.totalAmount;
    if (!Number.isSafeInteger(value) || value <= 0)
      throw new ConflictException('The booking has an invalid payment amount');
    await this.currency.assertConfigured(currency);
    void this.stripe.client;

    const payments = this.model();
    await payments.init();
    const lookup = { bookingType: input.bookingType, bookingId };
    const payment = await payments
      .findOneAndUpdate(
        lookup,
        {
          $setOnInsert: {
            userId: booking.userId,
            acceptanceId: new Types.ObjectId(receipt.acceptanceId),
            holdExpiresAt: booking.holdExpiresAt,
            amount: value,
            currency,
            status: PaymentStatus.Pending,
          },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .orFail()
      .exec();
    if (
      !payment.userId.equals(booking.userId) ||
      payment.amount !== value ||
      payment.currency !== currency
    ) {
      throw new ConflictException('The payment no longer matches this booking');
    }
    if (!PAYABLE.includes(payment.status))
      throw new ConflictException('This payment can no longer be submitted');

    const intent = await this.findOrCreateIntent(payment);
    await this.requireOpenHold(actor, input.bookingType, bookingId);
    const current = await payments.findById(payment._id).orFail();
    if (intent.status === 'canceled') {
      await this.markCancelled(current);
      throw new ConflictException('This Stripe payment was cancelled');
    }
    const maySubmit =
      PAYABLE.includes(current.status) &&
      [
        'requires_payment_method',
        'requires_confirmation',
        'requires_action',
      ].includes(intent.status);
    if (maySubmit && !intent.client_secret)
      throw new ServiceUnavailableException(
        'Stripe checkout is temporarily unavailable',
      );
    const armed =
      current.status === PaymentStatus.Failed
        ? await payments.findOneAndUpdate(
            { _id: current._id, status: PaymentStatus.Failed },
            { $set: { status: PaymentStatus.Pending } },
            { returnDocument: 'after' },
          )
        : current;
    const ready = armed ?? (await payments.findById(current._id).orFail());
    return {
      ...(await this.view(ready)),
      clientSecret:
        maySubmit && PAYABLE.includes(ready.status)
          ? intent.client_secret
          : null,
    };
  }

  async retry(actor: AccessActor, id: string): Promise<PaymentCheckoutDto> {
    const payment = await this.getOwned(actor, id);
    return this.start(actor, {
      bookingType: payment.bookingType,
      bookingId: String(payment.bookingId),
    });
  }

  async get(actor: AccessActor, id: string): Promise<PaymentViewDto> {
    return this.view(await this.getOwned(actor, id));
  }

  async handleIntent(
    intent: Stripe.PaymentIntent,
    type: Stripe.Event.Type,
  ): Promise<void> {
    if (intent.metadata?.wayora_change_id) {
      await this.changes.handleIntent(intent, type);
      return;
    }
    const id = intent.metadata?.wayora_payment_id;
    if (!id || !Types.ObjectId.isValid(id)) return;
    const payment = await this.model().findById(id).exec();
    if (!payment) return;
    this.assertIntentMatches(payment, intent);
    await this.attachIntent(payment, intent);

    if (type === 'payment_intent.succeeded') {
      if (
        intent.status !== 'succeeded' ||
        intent.amount_received !== payment.amount
      ) {
        throw new BadRequestException(
          'Stripe did not capture the booking total',
        );
      }
      let confirmed: boolean;
      try {
        confirmed = await this.settle(payment._id, true);
      } catch (error) {
        if (!(error instanceof PaymentInventoryUnavailable)) throw error;
        confirmed = await this.settle(payment._id, false);
      }
      if (confirmed) await this.bookings.notifyConfirmedPayment(payment);
    } else if (
      type === 'payment_intent.canceled' &&
      intent.status === 'canceled'
    ) {
      await this.markCancelled(payment);
    } else if (
      type === 'payment_intent.payment_failed' &&
      intent.status === 'requires_payment_method'
    ) {
      await this.model().updateOne(
        { _id: id, status: PaymentStatus.Pending },
        { $set: { status: PaymentStatus.Failed } },
      );
    }
  }

  @Cron(CronExpression.EVERY_30_SECONDS, {
    name: 'stripe-payment-expiry',
    waitForCompletion: true,
  })
  async cancelExpiredIntents(): Promise<void> {
    if (!this.payments || !this.stripe.enabled) return;
    const due = await this.payments
      .find({
        status: { $in: PAYABLE },
        holdExpiresAt: { $lte: new Date() },
        $or: [
          { stripePaymentId: { $type: 'string' } },
          {
            holdExpiresAt: {
              $gt: new Date(Date.now() - INTENT_REPLAY_MS + 10 * 60 * 1000),
            },
          },
        ],
      })
      .sort({ updatedAt: 1 })
      .limit(50)
      .exec();
    for (const payment of due) {
      try {
        // A payment hold can expire before checkout ever creates a Stripe intent.
        // There is nothing to cancel at Stripe in that case; creating an intent
        // now would briefly create a chargeable object for an already closed hold.
        if (!payment.stripePaymentId) {
          await this.markCancelled(payment);
          continue;
        }
        const intent = await this.findOrCreateIntent(payment);
        if (intent.status === 'canceled') await this.markCancelled(payment);
        else if (intent.status !== 'succeeded') {
          const cancelled = await this.stripe.client.paymentIntents.cancel(
            intent.id,
            {},
            { idempotencyKey: `expire:${payment._id}` },
          );
          this.assertIntentMatches(payment, cancelled);
          if (cancelled.status === 'canceled')
            await this.markCancelled(payment);
        }
      } catch {
        this.logger.warn(
          `Could not cancel Stripe intent for expired payment ${payment._id}`,
        );
      } finally {
        // Rotate failures and already-captured intents so other expired payments can be processed.
        await this.payments.updateOne(
          { _id: payment._id, status: { $in: PAYABLE } },
          { $set: { updatedAt: new Date() } },
        );
      }
    }
  }

  private async settle(
    id: Types.ObjectId,
    tryConfirm: boolean,
  ): Promise<boolean> {
    const payments = this.model();
    const session = await payments.db.startSession();
    try {
      return await session.withTransaction(async () => {
        const payment = await payments.findById(id).session(session).orFail();
        if (payment.status === PaymentStatus.Succeeded) return true;
        if (payment.status === PaymentStatus.RefundRequired) return false;

        const confirmed =
          tryConfirm && (await this.bookings.confirm(payment, session));
        if (!confirmed) {
          await this.refunds.requestRefund(
            {
              bookingId: payment.bookingId,
              bookingType: refundBookingType(payment.bookingType),
              userId: payment.userId,
              paidAmount: { value: payment.amount, currency: payment.currency },
              reason: RefundReason.PaidAfterHold,
              percentage: 100,
            },
            session,
          );
        }
        await payments.updateOne(
          { _id: id },
          {
            $set: {
              status: confirmed
                ? PaymentStatus.Succeeded
                : PaymentStatus.RefundRequired,
            },
          },
          { session },
        );
        return confirmed;
      });
    } finally {
      await session.endSession();
    }
  }

  private async requireOpenHold(
    actor: AccessActor,
    type: PolicyBookingType,
    bookingId: Types.ObjectId,
  ) {
    const booking = await this.bookings.get(type, bookingId);
    if (!booking || String(booking.userId) !== actor.id)
      throw new NotFoundException('Booking not found');
    if (
      booking.status !== FlightBookingStatus.PendingPayment ||
      !booking.holdExpiresAt ||
      booking.holdExpiresAt <= new Date()
    ) {
      throw new ConflictException(
        'The booking must have an active payment hold',
      );
    }
    return booking;
  }

  private async findOrCreateIntent(
    payment: PaymentDocument,
  ): Promise<Stripe.PaymentIntent> {
    const stripe = this.stripe.client;
    let intent: Stripe.PaymentIntent;
    try {
      intent = payment.stripePaymentId
        ? await stripe.paymentIntents.retrieve(payment.stripePaymentId)
        : await stripe.paymentIntents.create(
            {
              amount: payment.amount,
              currency: payment.currency.toLowerCase(),
              allowed_payment_method_types: ['card'],
              automatic_payment_methods: {
                enabled: true,
                allow_redirects: 'never',
              },
              metadata: { wayora_payment_id: String(payment._id) },
            },
            { idempotencyKey: `payment:${payment._id}` },
          );
    } catch {
      throw new ServiceUnavailableException(
        'Stripe checkout is temporarily unavailable',
      );
    }
    this.assertIntentMatches(payment, intent);
    await this.attachIntent(payment, intent);
    return intent;
  }

  private assertIntentMatches(
    payment: PaymentDocument,
    intent: Stripe.PaymentIntent,
  ): void {
    if (
      intent.livemode !== false ||
      intent.metadata?.wayora_payment_id !== String(payment._id) ||
      (payment.stripePaymentId && payment.stripePaymentId !== intent.id) ||
      intent.amount !== payment.amount ||
      intent.currency.toUpperCase() !== payment.currency
    ) {
      throw new BadRequestException(
        'Stripe payment does not match the booking',
      );
    }
  }

  private async attachIntent(
    payment: PaymentDocument,
    intent: Stripe.PaymentIntent,
  ): Promise<void> {
    if (payment.stripePaymentId) return;
    const result = await this.model().updateOne(
      {
        _id: payment._id,
        stripePaymentId: { $in: [null, intent.id] },
      },
      { $set: { stripePaymentId: intent.id } },
    );
    if (result.matchedCount !== 1)
      throw new ConflictException(
        'A different Stripe intent is already linked',
      );
  }

  private async markCancelled(payment: PaymentDocument): Promise<void> {
    await this.model().updateOne(
      { _id: payment._id, status: { $in: PAYABLE } },
      { $set: { status: PaymentStatus.Cancelled } },
    );
  }

  private async getOwned(
    actor: AccessActor,
    id: string,
  ): Promise<PaymentDocument> {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Payment not found');
    const payment = await this.model()
      .findOne({
        _id: new Types.ObjectId(id),
        ...(actor.role === UserRole.Administrator
          ? {}
          : { userId: new Types.ObjectId(actor.id) }),
      })
      .exec();
    if (!payment) throw new NotFoundException('Payment not found');
    return payment;
  }

  private async view(payment: PaymentDocument): Promise<PaymentViewDto> {
    const refund = await this.refunds.findForBooking(
      payment.bookingId,
      refundBookingType(payment.bookingType),
    );
    return {
      id: String(payment._id),
      bookingType: payment.bookingType,
      bookingId: String(payment.bookingId),
      status: payment.status,
      amount: payment.amount,
      currency: payment.currency,
      holdExpiresAt: payment.holdExpiresAt.toISOString(),
      refundStatus: refund?.status ?? null,
    };
  }

  private model(): Model<Payment> {
    if (!this.payments)
      throw new ServiceUnavailableException('Payment storage is unavailable');
    return this.payments;
  }
}

function refundBookingType(type: PolicyBookingType): RefundBookingType {
  return type === PolicyBookingType.Flight
    ? RefundBookingType.Flight
    : RefundBookingType.Hotel;
}
