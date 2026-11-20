import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export enum ItineraryVisibility { Public = 'public', Private = 'private' }

@Schema({ _id: false, versionKey: false })
export class ItineraryActivity {
  @Prop({ required: true, trim: true, maxlength: 160 }) title!: string;
  @Prop({ type: String, trim: true, maxlength: 2000, default: '' }) description!: string;
  @Prop({ type: String, trim: true, maxlength: 250, default: '' }) location!: string;
  @Prop({ required: true, min: 1, max: 60 }) dayNumber!: number;
  @Prop({ type: String, trim: true, match: /^([01]\d|2[0-3]):[0-5]\d$/, default: null }) startTime?: string | null;
  @Prop({ type: Number, min: 1, max: 1440, default: null }) durationMinutes?: number | null;
}
export const ItineraryActivitySchema = SchemaFactory.createForClass(ItineraryActivity);

@Schema({ collection: 'itineraries', timestamps: true, versionKey: false })
export class Itinerary {
  @Prop({ type: Types.ObjectId, required: true, index: true }) ownerId!: Types.ObjectId;
  @Prop({ required: true, trim: true, maxlength: 160 }) title!: string;
  @Prop({ required: true, trim: true, maxlength: 4000 }) description!: string;
  @Prop({ required: true, trim: true, index: true }) destinationCity!: string;
  @Prop({ required: true, trim: true, index: true }) destinationCountry!: string;
  @Prop({ type: Date, required: true }) startDate!: Date;
  @Prop({ type: Date, required: true }) endDate!: Date;
  @Prop({ type: String, enum: Object.values(ItineraryVisibility), default: ItineraryVisibility.Private, index: true }) visibility!: ItineraryVisibility;
  @Prop({ type: [ItineraryActivitySchema], default: [] }) activities!: ItineraryActivity[];
  @Prop({ type: Types.ObjectId, default: null }) clonedFromId?: Types.ObjectId | null;
}
export type ItineraryDocument = HydratedDocument<Itinerary>;
export const ItinerarySchema = SchemaFactory.createForClass(Itinerary);
ItinerarySchema.index({ visibility: 1, destinationCountry: 1, destinationCity: 1, createdAt: -1 });
ItinerarySchema.index({ ownerId: 1, createdAt: -1 });
