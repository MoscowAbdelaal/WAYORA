import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { RefundBookingType, RefundReason, RefundStatus } from '../refund-status';

export type RefundDocument = HydratedDocument<Refund>;

@Schema({ _id: false, versionKey: false })
export class RefundAmount {
  /** Integer minor units of the platform currency (PAY-04). */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  value!: number;

  @Prop({ required: true, uppercase: true, match: /^[A-Z]{3}$/ })
  currency!: string;
}

/**
 * Durable refund request. The cancellation transaction records it, and the worker executes it after commit.
 */
@Schema({ collection: 'refunds', timestamps: true, versionKey: false })
export class Refund {
  /** A booking may have multiple refund operations (fare adjustments and cancellation). */
  @Prop({ type: Types.ObjectId, required: true, index: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(RefundBookingType), required: true })
  bookingType!: RefundBookingType;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: RefundAmount, required: true })
  amount!: RefundAmount;

  /** Share of the paid amount being refunded (100 for airline cancellations). */
  @Prop({ required: true, validate: (value: number) => value > 0, max: 100 })
  percentage!: number;

  @Prop({ type: String, enum: Object.values(RefundReason), required: true })
  reason!: RefundReason;

  @Prop({ type: String, enum: Object.values(RefundStatus), default: RefundStatus.Pending, required: true, index: true })
  status!: RefundStatus;

  /** Pass to Stripe as the Idempotency-Key so retries can never create a second Stripe refund. */
  @Prop({ required: true, unique: true })
  idempotencyKey!: string;

  @Prop({ type: String, default: null })
  stripeRefundId!: string | null;

  /** Stripe PaymentIntent this part-refund is charged back against. Null on legacy records. */
  @Prop({ type: String, default: null })
  sourcePaymentIntentId!: string | null;

  /** Captured amount on sourcePaymentIntentId when this refund was allocated. */
  @Prop({ type: Number, default: null, min: 1 })
  sourceAmount!: number | null;

  /** Stable operation identifier shared by all payment-intent parts of one refund operation. */
  @Prop({ type: String, default: null, index: true })
  operationId!: string | null;

  @Prop({ type: String, default: null })
  failureReason!: string | null;

  @Prop({ default: 0, min: 0 })
  attempts!: number;

  /** Next worker lease or retry time. Null means Stripe returned a terminal result. */
  @Prop({ type: Date, default: () => new Date() })
  nextAttemptAt!: Date | null;

  @Prop({ type: String, enum: [...Object.values(RefundStatus), null], default: null })
  notifiedStatus!: RefundStatus | null;
}

export const RefundSchema = SchemaFactory.createForClass(Refund);
RefundSchema.index({ status: 1, nextAttemptAt: 1 });
RefundSchema.index({ bookingId: 1, operationId: 1 });
RefundSchema.index({ stripeRefundId: 1 }, { unique: true, partialFilterExpression: { stripeRefundId: { $type: 'string' } } });
