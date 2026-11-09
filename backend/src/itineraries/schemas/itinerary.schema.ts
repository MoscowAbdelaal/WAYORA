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
}

export const ItinerarySchema = SchemaFactory.createForClass(Itinerary);
