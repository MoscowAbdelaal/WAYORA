import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { PolicyBookingType } from '../dto/booking-policies.dto';

export enum PaymentStatus {
  Pending = 'Pending',
  Failed = 'Failed',
  Succeeded = 'Succeeded',
  Cancelled = 'Cancelled',
  RefundRequired = 'Refund Required',
}

export type PaymentDocument = HydratedDocument<Payment>;

@Schema({ collection: 'payments', timestamps: true, versionKey: false })
export class Payment {
  @Prop({ type: String, enum: PolicyBookingType, required: true })
  bookingType!: PolicyBookingType;

  @Prop({ type: Types.ObjectId, required: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  acceptanceId!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  holdExpiresAt!: Date;

  @Prop({ type: String, default: null })
  stripePaymentId!: string | null;

  @Prop({ type: String, default: null })
  stripeCheckoutSessionId!: string | null;

  @Prop({ type: Number, required: true, default: 0, min: 0 })
  checkoutSessionVersion!: number;

  @Prop({ required: true, min: 1, validate: Number.isSafeInteger })
  amount!: number;

  @Prop({ required: true, uppercase: true, match: /^[A-Z]{3}$/ })
  currency!: string;

  @Prop({
    type: String,
    enum: PaymentStatus,
    required: true,
    default: PaymentStatus.Pending,
  })
  status!: PaymentStatus;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);
PaymentSchema.index({ bookingType: 1, bookingId: 1 }, { unique: true });
PaymentSchema.index(
  { stripePaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { stripePaymentId: { $type: 'string' } },
  },
);
PaymentSchema.index(
  { stripeCheckoutSessionId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      stripeCheckoutSessionId: { $type: 'string' },
    },
  },
);
PaymentSchema.index({ status: 1, holdExpiresAt: 1 });
