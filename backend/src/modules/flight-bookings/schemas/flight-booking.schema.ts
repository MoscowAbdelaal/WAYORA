import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { FlightBookingCloseReason, FlightBookingStatus } from '../flight-booking-status';

export type FlightBookingDocument = HydratedDocument<FlightBooking>;

@Schema({ _id: false, versionKey: false })
export class FlightBookingAmount {
  /** Integer minor units of the platform currency (PAY-04). */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  value!: number;

  @Prop({ required: true, uppercase: true, match: /^[A-Z]{3}$/ })
  currency!: string;
}

/**
 * Flight booking. MINIMAL VERSION created for FLT-06 with only the fields cancellation needs. The
 * FLT-19/22/23 owner adds passengers, baggage, booking reference, payment linkage, e-ticket data,
 * and the hold/confirmation workflows. See docs/architecture/flight-cancellation-integration.md.
 */
@Schema({ collection: 'flight_bookings', timestamps: true, versionKey: false })
export class FlightBooking {
  /** The registered user who made the booking. */
  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  flightId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  cabinId!: Types.ObjectId;

  /** Seats held (Pending Payment) or booked (Confirmed) in the cabin. */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  seats!: number;

  @Prop({ type: String, enum: Object.values(FlightBookingStatus), required: true })
  status!: FlightBookingStatus;

  /** Agreed total snapshotted at booking time; never re-read from the cabin price (FLT-05). */
  @Prop({ type: FlightBookingAmount, required: true })
  totalAmount!: FlightBookingAmount;

  /** End of the 10-minute payment hold for Pending Payment bookings (FLT-22). */
  @Prop({ type: Date, default: null })
  holdExpiresAt!: Date | null;

  @Prop({ type: Date, default: null })
  cancelledAt!: Date | null;

  @Prop({ type: Date, default: null })
  expiredAt!: Date | null;

  @Prop({ type: String, enum: [...Object.values(FlightBookingCloseReason), null], default: null })
  closeReason!: FlightBookingCloseReason | null;
}

export const FlightBookingSchema = SchemaFactory.createForClass(FlightBooking);
FlightBookingSchema.index({ flightId: 1, status: 1 });
