import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type HotelRoomDocument = HydratedDocument<HotelRoom>;

@Schema({ _id: false })
export class HotelRoomAvailabilityPeriod {
  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  startDate!: string;

  @Prop({ required: true, match: /^\d{4}-\d{2}-\d{2}$/ })
  endDate!: string;
}

export const HotelRoomAvailabilityPeriodSchema = SchemaFactory.createForClass(HotelRoomAvailabilityPeriod);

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
}

export const HotelRoomSchema = SchemaFactory.createForClass(HotelRoom);
HotelRoomSchema.index({ hotelId: 1, name: 1 }, { unique: true });
