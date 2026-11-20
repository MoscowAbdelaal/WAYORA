import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { BookingStatus } from '../booking-status';

export type BookingDocument = HydratedDocument<Booking>;

/** A user's reservation of an existing scheduled flight. */
@Schema({ collection: 'bookings', timestamps: true, versionKey: false })
export class Booking {
  @Prop({ required: true, unique: true, trim: true, uppercase: true, index: true })
  bookingReference!: string;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Flight', index: true })
  flightId!: Types.ObjectId;

  /** Snapshot fields preserve the booked itinerary if the source flight is later edited. */
  @Prop({ required: true, trim: true, uppercase: true })
  flightNumber!: string;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Airline' })
  airlineId!: Types.ObjectId;

  @Prop({ required: true, trim: true, uppercase: true })
  departureAirport!: string;

  @Prop({ required: true, trim: true, uppercase: true })
  arrivalAirport!: string;

  @Prop({ type: Date, required: true })
  departureTime!: Date;

  @Prop({ type: Date, required: true })
  arrivalTime!: Date;

  @Prop({ type: Number, required: true, min: 1, max: 9 })
  passengerCount!: number;

  @Prop({ type: String, enum: Object.values(BookingStatus), default: BookingStatus.PendingPayment, required: true, index: true })
  status!: BookingStatus;
}

export const BookingSchema = SchemaFactory.createForClass(Booking);
BookingSchema.index({ userId: 1, createdAt: -1 });
