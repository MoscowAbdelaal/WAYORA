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

export interface RefundRequest {
  bookingId: Types.ObjectId;
  bookingType: RefundBookingType;
  userId: Types.ObjectId;
  /** The amount the user paid, as stored on the booking. */
  paidAmount: PlatformMoney;
  percentage: number;
  reason: RefundReason;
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
  ) {}

  /** Stable key used both for the record and as the Stripe Idempotency-Key. */
  static idempotencyKey(
    bookingType: RefundBookingType,
    bookingId: Types.ObjectId,
  ): string {
    return `refund:${bookingType}:${bookingId.toString()}`;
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
      (input.reason !== RefundReason.UserCancellation &&
        input.percentage !== 100)
    ) {
      throw new BadRequestException(
        'Refund amount must be positive and no greater than the paid amount',
      );
    }
    const idempotencyKey = RefundService.idempotencyKey(
      input.bookingType,
      input.bookingId,
    );

    const result = await refunds.findOneAndUpdate(
      { bookingId: input.bookingId },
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
      !refund.userId.equals(input.userId) ||
      refund.amount.value !== value ||
      refund.amount.currency !== input.paidAmount.currency ||
      refund.reason !== input.reason ||
      refund.percentage !== input.percentage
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

  async findForBooking(
    bookingId: Types.ObjectId,
    bookingType: RefundBookingType,
    session?: ClientSession,
  ) {
    const refund = await this.refunds
      ?.findOne({ bookingId, bookingType })
      .select('amount status')
      .session(session ?? null)
      .lean()
      .exec();
    return refund
      ? { id: String(refund._id), amount: refund.amount, status: refund.status }
      : null;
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
}
