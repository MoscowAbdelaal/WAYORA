import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import type { PlatformMoney } from '../../common/currency/platform-money';
import { UserRole } from '../auth/schemas/user.schema';
import type { AccessActor } from '../authorization/resource-access.policy';
import { RefundBookingType, RefundReason, RefundStatus } from './refund-status';
import { Refund, RefundDocument } from './schemas/refund.schema';
import { Payment, PaymentStatus } from './schemas/payment.schema';
import { FlightBookingChange, FlightBookingChangeStatus } from './schemas/flight-booking-change.schema';
import { PolicyBookingType } from './dto/booking-policies.dto';

export interface RefundRequest {
  bookingId: Types.ObjectId;
  bookingType: RefundBookingType;
  userId: Types.ObjectId;
  /** The amount the user paid, as stored on the booking. */
  paidAmount: PlatformMoney;
  percentage: number;
  reason: RefundReason;
  /** Stable identifier for an individual fare-change or cancellation operation. */
  operationId?: string;
  /** Captured Stripe payment source for this allocated part of a refund. */
  sourcePaymentIntentId?: string;
  sourceAmount?: number;
}

export interface BookingRefundAmountRequest {
  bookingId: Types.ObjectId;
  bookingType: RefundBookingType;
  userId: Types.ObjectId;
  amount: number;
  currency: string;
  reason: RefundReason;
  operationId: string;
}

export function refundMinorUnits(paid: number, percentage: number): number {
  return percentage === 100 ? paid : Math.round((paid * percentage) / 100);
}

/**
 * Records refund requests for the worker. This service can participate in booking transactions.
 */
@Injectable()
export class RefundService {
  constructor(
    @Optional() private readonly currency?: PlatformCurrencyService,
    @Optional()
    @InjectModel(Refund.name)
    private readonly refunds?: Model<Refund>,
    @Optional() @InjectModel(Payment.name)
    private readonly payments?: Model<Payment>,
    @Optional() @InjectModel(FlightBookingChange.name)
    private readonly changes?: Model<FlightBookingChange>,
  ) {}

  /** Stable key used both for the record and as the Stripe Idempotency-Key. */
  static idempotencyKey(
    bookingType: RefundBookingType,
    bookingId: Types.ObjectId,
    operationId?: string,
  ): string {
    return `refund:${bookingType}:${bookingId.toString()}${operationId ? `:${operationId}` : ''}`;
  }

  /**
   * Records a refund request for a booking, at most once. Repeated or concurrent calls for the same
   * booking return the existing record (unique bookingId + upsert) and never create a second refund.
   * Runs inside the caller's transaction when a session is given.
   */
  async requestRefund(
    input: RefundRequest,
    session?: ClientSession,
  ): Promise<{ refund: RefundDocument; created: boolean }> {
    const refunds = this.requireRefunds();
    if (!this.currency) {
      throw new ServiceUnavailableException(
        'Refunds are unavailable because the platform currency is not configured',
      );
    }
    await this.currency.assertConfigured(input.paidAmount.currency);
    const value = refundMinorUnits(input.paidAmount.value, input.percentage);
    if (
      !Number.isSafeInteger(input.paidAmount.value) ||
      !Number.isFinite(input.percentage) ||
      input.percentage <= 0 ||
      input.percentage > 100 ||
      !Number.isSafeInteger(value) ||
      value < 1 ||
      value > input.paidAmount.value ||
      (!input.sourcePaymentIntentId && input.reason !== RefundReason.UserCancellation &&
        input.percentage !== 100)
    ) {
      throw new BadRequestException(
        'Refund amount must be positive and no greater than the paid amount',
      );
    }
    if (input.operationId && (!/^[\w:-]{1,120}$/.test(input.operationId))) {
      throw new BadRequestException('Refund operation identifier is invalid');
    }
    if (input.sourcePaymentIntentId && (!input.sourceAmount || !Number.isSafeInteger(input.sourceAmount) || input.sourceAmount < value)) {
      throw new BadRequestException('Refund source amount is invalid');
    }
    const idempotencyKey = RefundService.idempotencyKey(input.bookingType, input.bookingId, input.operationId);

    const result = await refunds.findOneAndUpdate(
      { idempotencyKey },
      {
        $setOnInsert: {
          bookingId: input.bookingId,
          bookingType: input.bookingType,
          userId: input.userId,
          amount: { value, currency: input.paidAmount.currency },
          percentage: input.percentage,
          reason: input.reason,
          status: RefundStatus.Pending,
          idempotencyKey,
          stripeRefundId: null,
          sourcePaymentIntentId: input.sourcePaymentIntentId ?? null,
          sourceAmount: input.sourcePaymentIntentId ? input.sourceAmount : null,
          operationId: input.operationId ?? null,
          failureReason: null,
          attempts: 0,
        },
      },
      {
        upsert: true,
        returnDocument: 'after',
        includeResultMetadata: true,
        session,
      },
    );
    const refund = result.value!;
    if (
      refund.bookingType !== input.bookingType ||
      !refund.bookingId.equals(input.bookingId) ||
      !refund.userId.equals(input.userId) ||
      refund.amount.value !== value ||
      refund.amount.currency !== input.paidAmount.currency ||
      refund.reason !== input.reason ||
      refund.percentage !== input.percentage ||
      refund.sourcePaymentIntentId !== (input.sourcePaymentIntentId ?? null) ||
      refund.sourceAmount !== (input.sourcePaymentIntentId ? input.sourceAmount : null)
    ) {
      throw new ConflictException(
        'An incompatible refund request already exists for this booking',
      );
    }
    return {
      refund,
      created: !result.lastErrorObject?.updatedExisting,
    };
  }

  /** Allocates a fixed refund across captured intents, accounting for earlier pending or completed refunds. */
  async requestBookingRefundAmount(
    input: BookingRefundAmountRequest,
    session?: ClientSession,
  ): Promise<{ refund: { id: string; amount: PlatformMoney; status: RefundStatus }; created: boolean }> {
    if (!/^[\w:-]{1,120}$/.test(input.operationId) || !Number.isSafeInteger(input.amount) || input.amount < 1) {
      throw new BadRequestException('Refund amount or operation identifier is invalid');
    }
    if (!this.currency) throw new ServiceUnavailableException('Refunds are unavailable because the platform currency is not configured');
    await this.currency.assertConfigured(input.currency);
    const refunds = this.requireRefunds();
    const operationPattern = new RegExp(`^${escapeRegex(input.operationId)}:`);
    const existing = await refunds.find({ bookingId: input.bookingId, bookingType: input.bookingType, operationId: operationPattern })
      .session(session ?? null).lean().exec();
    if (existing.length) {
      const existingAmount = existing.reduce((total, refund) => total + refund.amount.value, 0);
      if (existingAmount !== input.amount || existing.some((refund) => refund.reason !== input.reason || refund.amount.currency !== input.currency)) {
        throw new ConflictException('An incompatible refund operation already exists for this booking');
      }
      return { refund: aggregateRefunds(existing), created: false };
    }

    const payment = await this.requirePayments().findOne({
      bookingId: input.bookingId,
      userId: input.userId,
      bookingType: input.bookingType === RefundBookingType.Flight ? PolicyBookingType.Flight : PolicyBookingType.Hotel,
      status: PaymentStatus.Succeeded,
      currency: input.currency,
      stripePaymentId: { $type: 'string' },
    }).session(session ?? null).select('stripePaymentId amount createdAt').lean().exec() as { stripePaymentId: string | null; amount: number; createdAt: Date } | null;
    if (!payment?.stripePaymentId) throw new ConflictException('A captured payment is required for this refund');

    const sources: Array<{ stripePaymentId: string; amount: number; createdAt: Date }> = [{
      stripePaymentId: payment.stripePaymentId,
      amount: payment.amount,
      createdAt: payment.createdAt,
    }];
    if (input.bookingType === RefundBookingType.Flight && this.changes) {
      const paidChanges = await this.changes.find({
        bookingId: input.bookingId,
        userId: input.userId,
        status: FlightBookingChangeStatus.Applied,
        amountDifference: { $gt: 0 },
        currency: input.currency,
        stripePaymentId: { $type: 'string' },
      }).session(session ?? null).select('stripePaymentId amountDifference createdAt').lean().exec() as unknown as Array<{ stripePaymentId: string | null; amountDifference: number; createdAt: Date }>;
      sources.push(...paidChanges.map((change) => ({
        stripePaymentId: change.stripePaymentId!,
        amount: change.amountDifference,
        createdAt: change.createdAt,
      })));
    }
    sources.sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());

    const previous = await refunds.find({ bookingId: input.bookingId, bookingType: input.bookingType, 'amount.currency': input.currency })
      .session(session ?? null).select('amount sourcePaymentIntentId').lean().exec();
    const previousForReason = await refunds.find({ bookingId: input.bookingId, bookingType: input.bookingType, reason: input.reason, 'amount.currency': input.currency })
      .session(session ?? null).lean().exec();
    if (previousForReason.reduce((total, refund) => total + refund.amount.value, 0) >= input.amount) {
      return { refund: aggregateRefunds(previousForReason), created: false };
    }
    const alreadyReserved = new Map<string, number>();
    let legacyUnattributed = 0;
    for (const refund of previous) {
      if (refund.sourcePaymentIntentId) alreadyReserved.set(refund.sourcePaymentIntentId, (alreadyReserved.get(refund.sourcePaymentIntentId) ?? 0) + refund.amount.value);
      else legacyUnattributed += refund.amount.value;
    }
    alreadyReserved.set(payment.stripePaymentId, (alreadyReserved.get(payment.stripePaymentId) ?? 0) + legacyUnattributed);

    let remaining = input.amount;
    const allocations: Array<{ source: typeof sources[number]; amount: number }> = [];
    for (const source of sources) {
      const available = Math.max(0, source.amount - (alreadyReserved.get(source.stripePaymentId) ?? 0));
      const allocated = Math.min(remaining, available);
      if (allocated > 0) {
        allocations.push({ source, amount: allocated });
        remaining -= allocated;
      }
      if (remaining === 0) break;
    }
    if (remaining > 0) throw new ConflictException('The requested refund exceeds the captured amount remaining on this booking');

    for (const allocation of allocations) {
      await this.requestRefund({
        bookingId: input.bookingId,
        bookingType: input.bookingType,
        userId: input.userId,
        paidAmount: { value: allocation.source.amount, currency: input.currency },
        percentage: (allocation.amount / allocation.source.amount) * 100,
        reason: input.reason,
        operationId: `${input.operationId}:${allocation.source.stripePaymentId}`,
        sourcePaymentIntentId: allocation.source.stripePaymentId,
        sourceAmount: allocation.source.amount,
      }, session);
    }
    const created = await refunds.find({ bookingId: input.bookingId, bookingType: input.bookingType, operationId: operationPattern })
      .session(session ?? null).lean().exec();
    return { refund: aggregateRefunds(created), created: true };
  }

  async findForBooking(
    bookingId: Types.ObjectId,
    bookingType: RefundBookingType,
    session?: ClientSession,
  ) {
    const records = await this.refunds
      ?.find({ bookingId, bookingType })
      .select('_id amount status')
      .session(session ?? null)
      .lean()
      .exec();
    return records?.length ? aggregateRefunds(records) : null;
  }

  async get(actor: AccessActor, id: string) {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Refund not found');
    const refund = await this.requireRefunds()
      .findOne({
        _id: new Types.ObjectId(id),
        ...(actor.role === UserRole.Administrator
          ? {}
          : { userId: new Types.ObjectId(actor.id) }),
      })
      .lean()
      .exec();
    if (!refund) throw new NotFoundException('Refund not found');
    return {
      id: String(refund._id),
      bookingId: String(refund.bookingId),
      bookingType: refund.bookingType,
      amount: refund.amount,
      status: refund.status,
      reason: refund.reason,
    };
  }

  private requireRefunds(): Model<Refund> {
    if (!this.refunds) {
      throw new ServiceUnavailableException(
        'Refunds are unavailable because the database is not configured',
      );
    }
    return this.refunds;
  }

  private requirePayments(): Model<Payment> {
    if (!this.payments) throw new ServiceUnavailableException('Captured payments are unavailable');
    return this.payments;
  }
}

function aggregateRefunds(records: Array<{ _id: Types.ObjectId; amount: PlatformMoney; status: RefundStatus }>): { id: string; amount: PlatformMoney; status: RefundStatus } {
  const status = records.some((record) => record.status === RefundStatus.Pending)
    ? RefundStatus.Pending
    : records.some((record) => record.status === RefundStatus.Failed)
      ? RefundStatus.Failed
      : RefundStatus.Refunded;
  return {
    id: String(records[0]._id),
    amount: {
      value: records.reduce((total, record) => total + record.amount.value, 0),
      currency: records[0].amount.currency,
    },
    status,
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
