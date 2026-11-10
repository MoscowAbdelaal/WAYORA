import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ItineraryDocument = HydratedDocument<Itinerary>;

@Schema({ timestamps: true, versionKey: false })
export class Itinerary {
  @Prop({ required: true, trim: true, maxlength: 100 })
  title!: string;

  @Prop({ required: true, type: [String] })
  countries!: string[];

  @Prop({ required: true, type: Date })
  startDate!: Date;

  @Prop({ required: true, type: Types.ObjectId, ref: 'User', index: true })
  ownerId!: Types.ObjectId;

  @Prop({ type: String, enum: ['Private', 'Public'], default: 'Private' })
  visibility!: 'Private' | 'Public';

  // ITN-05 will maintain the count and city references when days are introduced.
  @Prop({ type: Number, default: 0, min: 0 })
  numberOfDays!: number;

  @Prop({ type: [String], default: [] })
  cityIds!: string[];

  createdAt!: Date;
  updatedAt!: Date;
}

export const ItinerarySchema = SchemaFactory.createForClass(Itinerary);
ItinerarySchema.index({ ownerId: 1, updatedAt: -1, _id: -1 });
ItinerarySchema.index({ visibility: 1, updatedAt: -1, _id: -1 });
