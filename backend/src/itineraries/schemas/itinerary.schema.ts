import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import { MAX_ITINERARY_DAYS } from '../itinerary-days';
import { ItineraryActivity, ItineraryActivitySchema } from './itinerary-activity.schema';
import { TransportCost, TransportCostSchema } from './transport-cost.schema';
import { BudgetEntry, BudgetEntrySchema } from './budget-entry.schema';
import { ItineraryBookingLink, ItineraryBookingLinkSchema } from './itinerary-booking-link.schema';

@Schema({ _id: true, versionKey: false })
export class ItineraryDay {
  _id!: Types.ObjectId;

  @Prop({ type: [ItineraryBookingLinkSchema], default: [] })
  bookingLinks!: ItineraryBookingLink[];

  @Prop({ type: String, required: true })
  cityId!: string;

  @Prop({ type: String, default: '' })
  notes!: string;

  @Prop({ type: [ItineraryActivitySchema], default: [] })
  activities!: ItineraryActivity[];

  @Prop({ type: [BudgetEntrySchema], default: [] })
  budgetEntries!: BudgetEntry[];
}

const ItineraryDaySchema = SchemaFactory.createForClass(ItineraryDay);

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

  @Prop({ type: Boolean, default: false, index: true })
  isHidden!: boolean;

  @Prop({ type: Date, default: null })
  hiddenAt!: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  hiddenBy!: Types.ObjectId | null;

  @Prop({ type: [ItineraryDaySchema], default: [], validate: {
    validator: (days: ItineraryDay[]) => days.length <= MAX_ITINERARY_DAYS,
    message: 'An itinerary cannot exceed 60 days',
  } })
  days!: ItineraryDay[];

  @Prop({ type: [TransportCostSchema], default: [] })
  transportCosts!: TransportCost[];

  @Prop({ type: Number, default: 0, min: 0 })
  numberOfDays!: number;

  @Prop({ type: [String], default: [] })
  cityIds!: string[];

  @Prop({ type: {
    sourceItineraryId: { type: Types.ObjectId, required: true },
    authorId: { type: Types.ObjectId, required: true },
    authorName: { type: String, required: true },
  }, _id: false })
  attribution?: { sourceItineraryId: Types.ObjectId; authorId: Types.ObjectId; authorName: string };

  createdAt!: Date;
  updatedAt!: Date;
}

export const ItinerarySchema = SchemaFactory.createForClass(Itinerary);
ItinerarySchema.index({ ownerId: 1, updatedAt: -1, _id: -1 });
ItinerarySchema.index({ visibility: 1, updatedAt: -1, _id: -1 });
