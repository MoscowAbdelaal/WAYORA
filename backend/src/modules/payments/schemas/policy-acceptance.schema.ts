import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import { PolicyBookingType } from '../dto/booking-policies.dto';
import type { BookingPolicySnapshot } from '../dto/booking-policies.dto';

@Schema({ collection: 'booking_policy_acceptances', versionKey: false })
export class PolicyAcceptance {
  @Prop({ type: String, enum: PolicyBookingType, required: true })
  bookingType!: PolicyBookingType;

  @Prop({ type: Types.ObjectId, required: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  userId!: Types.ObjectId;

  @Prop({ required: true })
  revision!: string;

  @Prop({ type: Date, required: true })
  acceptedAt!: Date;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  snapshot!: BookingPolicySnapshot;
}

export const PolicyAcceptanceSchema =
  SchemaFactory.createForClass(PolicyAcceptance);
PolicyAcceptanceSchema.index(
  { bookingType: 1, bookingId: 1, userId: 1, revision: 1 },
  { unique: true },
);
