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
 * PAY-03 refund record. MINIMAL VERSION created for FLT-06: it records refund requests with a
 * Pending status; executing them through the Stripe Refunds API (stripeRefundId, Refunded/Failed,
 * retries, webhook handling) is left to the PAY-03 owner. See docs/architecture/flight-cancellation-integration.md.
 */
@Schema({ collection: 'refunds', timestamps: true, versionKey: false })
export class Refund {
  /** At most one refund per booking: enforced by this unique index. */
  @Prop({ type: Types.ObjectId, required: true, unique: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(RefundBookingType), required: true })
  bookingType!: RefundBookingType;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: RefundAmount, required: true })
  amount!: RefundAmount;

  /** Share of the paid amount being refunded (100 for airline cancellations). */
  @Prop({ required: true, min: 1, max: 100 })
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

  @Prop({ type: String, default: null })
  failureReason!: string | null;

  @Prop({ default: 0, min: 0 })
  attempts!: number;
}

export const RefundSchema = SchemaFactory.createForClass(Refund);
