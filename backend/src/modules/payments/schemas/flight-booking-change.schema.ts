import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { FlightBookingSegmentDirection } from '../../flight-bookings/dto/select-seat.dto';

export enum FlightBookingChangeStatus {
  PendingPayment = 'Pending Payment',
  Applied = 'Applied',
  Cancelled = 'Cancelled',
}

export type FlightBookingChangeDocument = HydratedDocument<FlightBookingChange>;

@Schema({ collection: 'flight_booking_changes', timestamps: true, versionKey: false })
export class FlightBookingChange {
  @Prop({ type: Types.ObjectId, required: true, index: true }) bookingId!: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId!: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) originalFlightId!: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) originalCabinId!: Types.ObjectId;
  @Prop({ type: String, enum: Object.values(FlightBookingSegmentDirection), default: FlightBookingSegmentDirection.Outbound }) direction!: FlightBookingSegmentDirection;
  @Prop({ type: Types.ObjectId, required: true }) replacementFlightId!: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) replacementCabinId!: Types.ObjectId;
  @Prop({ required: true, min: 1, validate: Number.isInteger }) seats!: number;
  @Prop({ required: true, validate: Number.isSafeInteger }) amountDifference!: number;
  @Prop({ required: true, uppercase: true, match: /^[A-Z]{3}$/ }) currency!: string;
  @Prop({ type: String, enum: Object.values(FlightBookingChangeStatus), required: true }) status!: FlightBookingChangeStatus;
  @Prop({ type: String, default: null }) stripePaymentId!: string | null;
  @Prop({ type: String, default: null }) stripeCheckoutSessionId!: string | null;
  @Prop({ required: true }) idempotencyKey!: string;
  @Prop({ type: Date, default: null }) appliedAt!: Date | null;
}

export const FlightBookingChangeSchema = SchemaFactory.createForClass(FlightBookingChange);
FlightBookingChangeSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
FlightBookingChangeSchema.index({ status: 1, createdAt: 1 });
