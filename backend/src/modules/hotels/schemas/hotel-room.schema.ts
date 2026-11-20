import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { ProviderStatus } from '../../../common/provider-status';

export type HotelRoomDocument = HydratedDocument<HotelRoom>;

@Schema({ _id: false })
export class HotelRoomAvailabilityPeriod {
  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  startDate!: string;

  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  endDate!: string;
}

export const HotelRoomAvailabilityPeriodSchema = SchemaFactory.createForClass(HotelRoomAvailabilityPeriod);

@Schema({ _id: false })
export class HotelRoomHold {
  @Prop({ type: Types.ObjectId, required: true })
  reservationId!: Types.ObjectId;

  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  startDate!: string;

  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  endDate!: string;

  /** Null keeps the stay after payment. A timestamp is the unpaid hold deadline. */
  @Prop({ type: Date, default: null })
  holdExpiresAt!: Date | null;
}

export const HotelRoomHoldSchema = SchemaFactory.createForClass(HotelRoomHold);

/** A separately queried room unit owned by one hotel (HTL-03). */
@Schema({ collection: 'hotel_rooms', timestamps: true, versionKey: false })
export class HotelRoom {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  hotelId!: Types.ObjectId;

  /** Room number or human-readable name; unique within its hotel. */
  @Prop({ required: true, trim: true, maxlength: 120 })
  name!: string;

  @Prop({ required: true, trim: true, maxlength: 60 })
  type!: string;

  @Prop({ required: true, min: 1, validate: Number.isInteger })
  beds!: number;

  @Prop({ required: true, min: 1, validate: Number.isInteger })
  maxOccupancy!: number;

  /** Integer minor units in the configured platform currency (PAY-04). */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  pricePerNight!: number;

  @Prop({ required: true, uppercase: true, match: /^[A-Z]{3}$/ })
  currency!: string;

  /** Half-open [startDate, endDate) bookable periods, stored as ISO calendar dates. */
  @Prop({ type: [HotelRoomAvailabilityPeriodSchema], default: [] })
  availabilityPeriods!: HotelRoomAvailabilityPeriod[];

  /** Moderator blocks use the same half-open date representation as bookable periods. */
  @Prop({ type: [HotelRoomAvailabilityPeriodSchema], default: [] })
  blockedPeriods!: HotelRoomAvailabilityPeriod[];

  /**
   * Stays claimed by a reservation. A null `holdExpiresAt` is a confirmed stay.
   * A future `holdExpiresAt` is an unpaid hold. Expired holds do not claim the room.
   */
  @Prop({ type: [HotelRoomHoldSchema], default: [] })
  heldStays!: HotelRoomHold[];

  @Prop({ type: String, enum: Object.values(ProviderStatus), default: ProviderStatus.Active, index: true })
  status!: ProviderStatus;
}

export const HotelRoomSchema = SchemaFactory.createForClass(HotelRoom);
HotelRoomSchema.index({ hotelId: 1, name: 1 }, { unique: true });
HotelRoomSchema.index({ hotelId: 1, status: 1 });
