import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import type { PlatformMoney } from '../../common/currency/platform-money';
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

/**
 * PAY-03 refund requests. MINIMAL VERSION created for FLT-06: records an idempotent Pending refund
 * per booking. The PAY-03 owner adds Stripe execution, status updates, retries, and notifications.
 */
@Injectable()
export class RefundService {
  constructor(
    @Optional() private readonly currency?: PlatformCurrencyService,
    @Optional() @InjectModel(Refund.name) private readonly refunds?: Model<Refund>,
  ) {}

  /** Stable key used both for the record and as the Stripe Idempotency-Key. */
  static idempotencyKey(bookingType: RefundBookingType, bookingId: Types.ObjectId): string {
    return `refund:${bookingType}:${bookingId.toString()}`;
  }

  /**
   * Records a refund request for a booking, at most once. Repeated or concurrent calls for the same
   * booking return the existing record (unique bookingId + upsert) and never create a second refund.
   * Runs inside the caller's transaction when a session is given.
   */
  async requestRefund(input: RefundRequest, session?: ClientSession): Promise<{ refund: RefundDocument; created: boolean }> {
    const refunds = this.requireRefunds();
    if (!this.currency) {
      throw new ServiceUnavailableException('Refunds are unavailable because the platform currency is not configured');
    }
    await this.currency.assertConfigured(input.paidAmount.currency);
    const value = Math.round((input.paidAmount.value * input.percentage) / 100);
    const idempotencyKey = RefundService.idempotencyKey(input.bookingType, input.bookingId);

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
      { upsert: true, returnDocument: 'after', includeResultMetadata: true, session },
    );
    return { refund: result.value!, created: !result.lastErrorObject?.updatedExisting };
  }

  private requireRefunds(): Model<Refund> {
    if (!this.refunds) {
      throw new ServiceUnavailableException('Refunds are unavailable because the database is not configured');
    }
    return this.refunds;
  }
}
