import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { randomBytes } from 'node:crypto';
import {
  FlightBookingCloseReason,
  FlightBookingStatus,
} from '../flight-booking-status';
import { TripType } from '../../flights/round-trip';

export type FlightBookingDocument = HydratedDocument<FlightBooking>;

@Schema({ _id: false, versionKey: false })
export class FlightBookingAmount {
  /** Integer minor units of the platform currency (PAY-04). */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  value!: number;

  @Prop({ required: true, uppercase: true, match: /^[A-Z]{3}$/ })
  currency!: string;
}

/** Each passenger has its own `_id`, so other records (e.g. FLT-28 seat selections) can refer to it. */
@Schema({ versionKey: false })
export class FlightBookingPassenger {
  _id!: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: 100 })
  firstName!: string;

  @Prop({ required: true, trim: true, maxlength: 100 })
  lastName!: string;

  @Prop({ required: true, trim: true, lowercase: true, maxlength: 254 })
  email!: string;

  /** Number of paid extra bags selected for this passenger. */
  @Prop({ required: true, min: 0, validate: Number.isInteger, default: 0 })
  extraBags!: number;
}

/**
 * Flight booking. Passenger and extra baggage selections are captured at creation (FLT-19/21).
 * Booking reference, payment linkage, e-ticket data,
 * and the hold/confirmation workflows. See docs/architecture/flight-cancellation-integration.md.
 */
@Schema({ collection: 'flight_bookings', timestamps: true, versionKey: false })
export class FlightBooking {
  /** Opaque FLT-23 passenger-facing reference, stable for the life of the booking. */
  @Prop({
    type: String,
    required: true,
    uppercase: true,
    match: /^[A-F0-9]{16}$/,
    default: createBookingReference,
  })
  bookingReference!: string;

  /** The registered user who made the booking. */
  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  flightId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  cabinId!: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(TripType),
    default: TripType.OneWay,
    required: true,
  })
  tripType!: TripType;

  @Prop({ type: Types.ObjectId, default: null })
  returnFlightId!: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, default: null })
  returnCabinId!: Types.ObjectId | null;

  /** Seats held (Pending Payment) or booked (Confirmed) in the cabin. */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  seats!: number;

  /** Passenger details and baggage selections supplied by the booking owner. */
  @Prop({
    type: [FlightBookingPassenger],
    required: true,
    validate: (value: unknown[]) => value.length > 0,
  })
  passengers!: FlightBookingPassenger[];

  @Prop({
    type: String,
    enum: Object.values(FlightBookingStatus),
    required: true,
  })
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

  @Prop({
    type: String,
    enum: [...Object.values(FlightBookingCloseReason), null],
    default: null,
  })
  closeReason!: FlightBookingCloseReason | null;

  /** Stable per-owner retry key and request digest for reservation creation. */
  @Prop({ type: String, default: null })
  idempotencyKey!: string | null;

  @Prop({ type: String, default: null })
  requestDigest!: string | null;
}

export const FlightBookingSchema = SchemaFactory.createForClass(FlightBooking);
FlightBookingSchema.index(
  { bookingReference: 1 },
  { unique: true, sparse: true },
);
FlightBookingSchema.index({ flightId: 1, status: 1 });
FlightBookingSchema.index({ returnFlightId: 1, status: 1 });
FlightBookingSchema.index({ status: 1, holdExpiresAt: 1 });
FlightBookingSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  },
);

/** 64-bit opaque reference; uniqueness is enforced by the bookingReference index. */
export function createBookingReference(): string {
  return randomBytes(8).toString('hex').toUpperCase();
}
