import {
  Injectable,
  Logger,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Cron, CronExpression } from '@nestjs/schedule';
import { Model, Types } from 'mongoose';
import type Stripe from 'stripe';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import {
  NotificationCategory,
  NotificationType,
} from '../notifications/notification.constants';
import { NotificationService } from '../notifications/notification.service';
import { PolicyBookingType } from './dto/booking-policies.dto';
import { RefundBookingType, RefundReason, RefundStatus } from './refund-status';
import { refundMinorUnits } from './refund.service';
import { Payment, PaymentStatus } from './schemas/payment.schema';
import { Refund, RefundDocument } from './schemas/refund.schema';
import { FlightBookingChange, FlightBookingChangeStatus } from './schemas/flight-booking-change.schema';
import { StripeTestGateway } from './stripe-test-gateway';

const RETRYABLE = [RefundStatus.Pending, RefundStatus.Failed];
const LEASE_MS = 5 * 60 * 1000;
const SEEDED_PAYMENT_INTENT_PREFIX = 'pi_seed_';

@Injectable()
export class RefundExecutionService {
  private readonly logger = new Logger(RefundExecutionService.name);

  constructor(
    private readonly stripe: StripeTestGateway,
    private readonly currency: PlatformCurrencyService,
    private readonly notifications: NotificationService,
    @Optional()
    @InjectModel(Refund.name)
    private readonly refunds?: Model<Refund>,
    @Optional()
    @InjectModel(Payment.name)
    private readonly payments?: Model<Payment>,
    @Optional() @InjectModel(FlightBookingChange.name)
    private readonly changes?: Model<FlightBookingChange>,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE, {
    name: 'stripe-refund-execution',
    waitForCompletion: true,
  })
  async processDueRefunds(): Promise<void> {
    if (!this.refunds || !this.payments) return;
    await this.deliverNotifications();
    if (!this.stripe.enabled) return;
    const now = new Date();
    const due = await this.refunds
      .find({
        status: { $in: RETRYABLE },
        $or: [
          { nextAttemptAt: { $lte: now } },
          { nextAttemptAt: { $exists: false } },
        ],
      })
      .sort({ nextAttemptAt: 1, _id: 1 })
      .limit(50)
      .select('_id')
      .lean()
      .exec();
    for (const refund of due) await this.execute(refund._id);
    await this.deliverNotifications();
  }

  async handleRefund(eventRefund: Stripe.Refund): Promise<void> {
    const id = eventRefund.metadata?.wayora_refund_id;
    if (!id || !Types.ObjectId.isValid(id)) return;
    const refund = await this.model().findById(id).exec();
    if (!refund) return;
    const paymentId = await this.requireCapturedPayment(refund);
    // Stripe can deliver an older event after a newer event. Reconcile the current Stripe object.
    const current = await this.retrieve(eventRefund.id);
    await this.record(refund, paymentId, current);
  }

  private async execute(id: Types.ObjectId): Promise<void> {
    const refunds = this.model();
    const now = new Date();
    const refund = await refunds.findOneAndUpdate(
      {
        _id: id,
        status: { $in: RETRYABLE },
        $or: [
          { nextAttemptAt: { $lte: now } },
          { nextAttemptAt: { $exists: false } },
        ],
      },
      {
        $set: { nextAttemptAt: new Date(now.getTime() + LEASE_MS) },
        $inc: { attempts: 1 },
      },
      { returnDocument: 'after' },
    );
    if (!refund) return;

    try {
      await this.currency.assertConfigured(refund.amount.currency);
      const paymentId = await this.requireCapturedPayment(refund);
      if (paymentId.startsWith(SEEDED_PAYMENT_INTENT_PREFIX)) {
        // Older demo seeds may lack nextAttemptAt. Keep their illustrative refund state,
        // but never send synthetic payment IDs to Stripe or retry them on every worker run.
        await refunds.updateOne(
          {
            _id: refund._id,
            attempts: refund.attempts,
            nextAttemptAt: refund.nextAttemptAt,
            status: { $in: RETRYABLE },
          },
          { $set: { nextAttemptAt: null } },
        );
        return;
      }
      const stripe = this.stripe.client;
      const existing = refund.stripeRefundId
        ? await this.retrieve(refund.stripeRefundId)
        : await this.findExisting(refund, paymentId);
      const result =
        existing ??
        (await stripe.refunds.create(
          {
            payment_intent: paymentId,
            amount: refund.amount.value,
            metadata: { wayora_refund_id: String(refund._id) },
            ...(refund.reason === RefundReason.UserCancellation
              ? { reason: 'requested_by_customer' }
              : {}),
          },
          { idempotencyKey: refund.idempotencyKey },
        ));
      await this.record(refund, paymentId, result);
    } catch (error: unknown) {
      this.logger.warn(
        `Stripe refund ${refund._id} could not be reconciled: ${this.describeFailure(error)}`,
      );
      const retryMs = Math.min(60, 2 ** Math.min(refund.attempts, 6)) * 60_000;
      await refunds.updateOne(
        {
          _id: refund._id,
          attempts: refund.attempts,
          nextAttemptAt: refund.nextAttemptAt,
          status: { $in: RETRYABLE },
        },
        {
          $set: {
            // A transport error can follow a successful Stripe request. Reconcile before declaring failure.
            status: RefundStatus.Pending,
            failureReason:
              'Stripe refund could not be reconciled. A retry is scheduled.',
            nextAttemptAt: new Date(Date.now() + retryMs),
          },
        },
      );
    }
  }

  private describeFailure(error: unknown): string {
    if (!(error instanceof Error)) return 'Unknown error';
    const cause = error.cause;
    const source = cause instanceof Error ? cause : error;

    const details = source as Error & {
      type?: unknown;
      code?: unknown;
      statusCode?: unknown;
      requestId?: unknown;
    };
    const safeLabel = (value: unknown): string | undefined =>
      typeof value === 'string' && /^[a-zA-Z0-9_.-]{1,80}$/.test(value)
        ? value
        : undefined;
    const message = source.message
      .replace(/\b(?:sk|rk|pk)_(?:test|live)_[a-zA-Z0-9]+\b/g, '[redacted]')
      .replace(/\bwhsec_[a-zA-Z0-9]+\b/g, '[redacted]')
      .replace(
        /\b(password|secret|token|authorization)\s*[:=]\s*\S+/gi,
        '$1=[redacted]',
      )
      .replace(/[\r\n\t]+/g, ' ')
      .slice(0, 240);
    const context = [
      safeLabel(details.type) && `type=${safeLabel(details.type)}`,
      safeLabel(details.code) && `code=${safeLabel(details.code)}`,
      typeof details.statusCode === 'number' &&
        Number.isInteger(details.statusCode) &&
        `status=${details.statusCode}`,
      safeLabel(details.requestId) &&
        `requestId=${safeLabel(details.requestId)}`,
    ].filter(Boolean);

    return [
      safeLabel(source.name) ?? 'Error',
      ...context,
      `message=${message || 'No error message'}`,
    ].join(' ');
  }

  private async findExisting(
    refund: RefundDocument,
    paymentId: string,
  ): Promise<Stripe.Refund | undefined> {
    // Stripe may prune idempotency keys after 24 hours. Search this intent before any create.
    for await (const candidate of this.stripe.client.refunds.list({
      payment_intent: paymentId,
      limit: 100,
    })) {
      if (candidate.metadata?.wayora_refund_id === String(refund._id))
        return candidate;
    }
    return undefined;
  }

  private async retrieve(id: string): Promise<Stripe.Refund> {
    try {
      return await this.stripe.client.refunds.retrieve(id);
    } catch (error: unknown) {
      throw new ServiceUnavailableException(
        'Stripe refund status is temporarily unavailable',
        { cause: error },
      );
    }
  }

  private async requireCapturedPayment(
    refund: RefundDocument,
  ): Promise<string> {
    if (refund.sourcePaymentIntentId) {
      if (!refund.sourceAmount || refundMinorUnits(refund.sourceAmount, refund.percentage) !== refund.amount.value) {
        throw new ServiceUnavailableException('Captured Stripe payment is unavailable');
      }
      const payment = await this.payments?.findOne({
        bookingId: refund.bookingId,
        userId: refund.userId,
        bookingType: refund.bookingType === RefundBookingType.Flight ? PolicyBookingType.Flight : PolicyBookingType.Hotel,
        currency: refund.amount.currency,
        status: { $in: [PaymentStatus.Succeeded, PaymentStatus.RefundRequired] },
        stripePaymentId: refund.sourcePaymentIntentId,
        amount: refund.sourceAmount,
      }).select('_id').lean().exec();
      if (payment) return refund.sourcePaymentIntentId;

      if (refund.bookingType === RefundBookingType.Flight && this.changes) {
        const paidChange = await this.changes.findOne({
          bookingId: refund.bookingId,
          userId: refund.userId,
          status: FlightBookingChangeStatus.Applied,
          stripePaymentId: refund.sourcePaymentIntentId,
          amountDifference: refund.sourceAmount,
          currency: refund.amount.currency,
        }).select('_id').lean().exec();
        if (paidChange) return refund.sourcePaymentIntentId;
      }
      throw new ServiceUnavailableException('Captured Stripe payment is unavailable');
    }
    const payment = await this.payments
      ?.findOne({
        bookingId: refund.bookingId,
        userId: refund.userId,
        bookingType:
          refund.bookingType === RefundBookingType.Flight
            ? PolicyBookingType.Flight
            : PolicyBookingType.Hotel,
        currency: refund.amount.currency,
        status:
          refund.reason === RefundReason.PaidAfterHold
            ? PaymentStatus.RefundRequired
            : PaymentStatus.Succeeded,
      })
      .select('stripePaymentId amount')
      .lean()
      .exec();
    if (
      !payment?.stripePaymentId ||
      refundMinorUnits(payment.amount, refund.percentage) !==
        refund.amount.value
    )
      throw new ServiceUnavailableException(
        'Captured Stripe payment is unavailable',
      );
    return payment.stripePaymentId;
  }

  private async record(
    refund: RefundDocument,
    paymentId: string,
    result: Stripe.Refund,
  ): Promise<void> {
    const intent =
      typeof result.payment_intent === 'string'
        ? result.payment_intent
        : result.payment_intent?.id;
    if (
      intent !== paymentId ||
      result.amount !== refund.amount.value ||
      result.currency.toUpperCase() !== refund.amount.currency ||
      result.metadata?.wayora_refund_id !== String(refund._id)
    ) {
      throw new ServiceUnavailableException(
        'Stripe refund does not match the stored request',
      );
    }
    const status =
      result.status === 'succeeded'
        ? RefundStatus.Refunded
        : result.status === 'failed' || result.status === 'canceled'
          ? RefundStatus.Failed
          : RefundStatus.Pending;
    await this.model().updateOne(
      {
        _id: refund._id,
        stripeRefundId: { $in: [null, result.id] },
        status: { $ne: RefundStatus.Refunded },
        ...(status === RefundStatus.Pending
          ? { $nor: [{ status: RefundStatus.Failed, nextAttemptAt: null }] }
          : {}),
      },
      {
        $set: {
          stripeRefundId: result.id,
          status,
          failureReason:
            status === RefundStatus.Failed
              ? (result.failure_reason ??
                'Stripe could not complete the refund.')
              : null,
          nextAttemptAt:
            status === RefundStatus.Pending
              ? new Date(Date.now() + 60_000)
              : null,
        },
      },
    );
  }

  private async deliverNotifications(): Promise<void> {
    const refunds = this.model();
    const records = await refunds
      .find({
        $expr: { $ne: ['$status', { $ifNull: ['$notifiedStatus', null] }] },
      })
      .sort({ updatedAt: 1 })
      .limit(50)
      .lean()
      .exec();
    for (const refund of records) {
      try {
        // A Stripe webhook can settle the request before the scheduled worker first sees it.
        if (
          refund.notifiedStatus == null &&
          refund.status !== RefundStatus.Pending
        ) {
          await this.notifyStatus(refund, RefundStatus.Pending);
        }
        await this.notifyStatus(refund, refund.status);
        await refunds.updateOne(
          { _id: refund._id, status: refund.status },
          { $set: { notifiedStatus: refund.status } },
        );
      } catch {
        this.logger.warn(
          `Could not deliver status notification for refund ${refund._id}`,
        );
      }
    }
  }

  private async notifyStatus(
    refund: Pick<Refund, 'bookingId' | 'userId'> & { _id: Types.ObjectId },
    status: RefundStatus,
  ): Promise<void> {
    const message =
      status === RefundStatus.Refunded
        ? 'Your refund was sent to your original payment method. Your bank may take additional time to post it.'
        : status === RefundStatus.Failed
          ? 'We could not complete your refund. Please contact support and include your booking reference.'
          : 'Your refund is being processed. We will update this booking when it has been sent.';
    await this.notifications.createNotificationOnce(String(refund.userId), {
      type: NotificationType.RefundUpdate,
      category: NotificationCategory.Refund,
      title: `Refund ${status.toLowerCase()}`,
      message,
      bookingId: String(refund.bookingId),
      eventId: `refund:${refund._id}:${status}`,
    });
  }

  private model(): Model<Refund> {
    if (!this.refunds)
      throw new ServiceUnavailableException('Refund storage is unavailable');
    return this.refunds;
  }
}
