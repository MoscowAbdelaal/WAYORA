import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BOOKING_REFERENCE_PATTERN } from '../../flight-bookings/booking-reference';
import { HotelReservationStatus } from '../hotel-reservation-status';

export type HotelReservationDocument = HydratedDocument<HotelReservation>;

@Schema({ _id: false, versionKey: false })
export class HotelReservationAmount {
  /** Integer minor units of the platform currency (PAY-04). Calculated by the server. */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  value!: number;

  @Prop({ required: true, uppercase: true, match: /^[A-Z]{3}$/ })
  currency!: string;
}

export enum HotelReservationCancellationInitiator {
  User = 'user',
  Provider = 'provider',
}

@Schema({ _id: false, versionKey: false })
export class HotelReservationRoom {
  @Prop({ type: Types.ObjectId, required: true })
  roomId!: Types.ObjectId;

  @Prop({ required: true })
  name!: string;

  @Prop({ required: true })
  type!: string;

  @Prop({ required: true, min: 1, validate: Number.isInteger })
  beds!: number;

  @Prop({ required: true, min: 1, validate: Number.isInteger })
  maxOccupancy!: number;

  @Prop({ required: true, min: 0, validate: Number.isInteger })
  adults!: number;

  /** Age in whole years, 0 through 17, for each child assigned to this room. */
  @Prop({ type: [Number], required: true, default: [] })
  children!: number[];

  @Prop({ required: true, min: 1, validate: Number.isInteger })
  pricePerNight!: number;

  @Prop({ required: true, uppercase: true, match: /^[A-Z]{3}$/ })
  currency!: string;

  @Prop({ required: true, min: 1, validate: Number.isInteger })
  totalStayPrice!: number;
}

export const HotelReservationRoomSchema = SchemaFactory.createForClass(HotelReservationRoom);

/**
 * Hotel reservation (HTL-16) and its 10-minute room hold (HTL-18).
 * Payments read `userId`, `status`, `totalAmount`, `holdExpiresAt`, and `bookingReference`.
 * Confirmation belongs to payment and must not run while this record is anything other than
 * Pending Payment with `holdExpiresAt` still in the future.
 */
@Schema({ collection: 'hotel_reservations', timestamps: true, versionKey: false })
export class HotelReservation {
  @Prop({ type: String, required: true, match: BOOKING_REFERENCE_PATTERN })
  bookingReference!: string;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: String })
  idempotencyKey?: string;

  @Prop({ type: String })
  requestDigest?: string;

  @Prop({ type: Types.ObjectId, required: true, index: true })
  hotelId!: Types.ObjectId;

  @Prop({ required: true })
  cityId!: string;

  @Prop({ required: true })
  cityName!: string;

  @Prop({ required: true, uppercase: true })
  countryCode!: string;

  @Prop({ required: true })
  countryName!: string;

  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  checkIn!: string;

  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  checkOut!: string;

  @Prop({ required: true, min: 1, validate: Number.isInteger })
  nights!: number;

  @Prop({ type: [HotelReservationRoomSchema], required: true })
  rooms!: HotelReservationRoom[];

  @Prop({ type: String, enum: Object.values(HotelReservationStatus), required: true })
  status!: HotelReservationStatus;

  @Prop({ type: HotelReservationAmount, required: true })
  totalAmount!: HotelReservationAmount;

  @Prop({ type: Date, required: true })
  holdExpiresAt!: Date;

  /** Set when an unpaid hold moves from Pending Payment to Expired. */
  @Prop({ type: Date, default: null })
  expiredAt!: Date | null;

  @Prop({ type: Date, default: null })
  cancelledAt!: Date | null;

  @Prop({ type: Number, min: 0, max: 100, default: null })
  userCancellationRefundPercentage!: number | null;

  @Prop({ type: Number, min: 0, max: 100, default: null })
  cancellationRefundPercentage!: number | null;

  /** Actor category for replaying the correct cancellation workflow. Legacy records may be null. */
  @Prop({ type: String, enum: Object.values(HotelReservationCancellationInitiator), default: null })
  cancellationInitiator!: HotelReservationCancellationInitiator | null;

  /** Set when a verified payment confirms the reservation. */
  @Prop({ type: Date, default: null })
  confirmedAt!: Date | null;

  /** PAY-01 payment id that confirmed this reservation. A second payment must not replace it. */
  @Prop({ type: String, default: null })
  paymentId!: string | null;

  /** Set after the confirmation notification is sent, so a webhook retry does not send another. */
  @Prop({ type: Date, default: null })
  confirmationNotifiedAt!: Date | null;

  /** Set when a confirmed stay moves to Completed after its check-out date. */
  @Prop({ type: Date, default: null })
  completedAt!: Date | null;
}

export const HotelReservationSchema = SchemaFactory.createForClass(HotelReservation);
HotelReservationSchema.index({ bookingReference: 1 }, { unique: true });
HotelReservationSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);
HotelReservationSchema.index({ paymentId: 1 }, { unique: true, partialFilterExpression: { paymentId: { $type: 'string' } } });
HotelReservationSchema.index({ status: 1, holdExpiresAt: 1 });
HotelReservationSchema.index({ status: 1, checkOut: 1 });
HotelReservationSchema.index({ checkIn: -1, bookingReference: 1 });
HotelReservationSchema.index({ 'rooms.roomId': 1, status: 1, holdExpiresAt: 1 });
HotelReservationSchema.index({ userId: 1, createdAt: -1 });
HotelReservationSchema.index({ createdAt: 1 });
