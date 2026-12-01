import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export type ItineraryBookingType = 'flight' | 'hotel';

@Schema({ _id: true, versionKey: false })
export class ItineraryBookingLink {
  _id!: Types.ObjectId;
  @Prop({ type: String, enum: ['flight', 'hotel'], required: true }) bookingType!: ItineraryBookingType;
  @Prop({ type: Types.ObjectId, required: true }) bookingId!: Types.ObjectId;
}
export const ItineraryBookingLinkSchema = SchemaFactory.createForClass(ItineraryBookingLink);
