import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ _id: true, versionKey: false })
export class ItineraryActivity {
  _id!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true, maxlength: 100 })
  name!: string;

  @Prop({ type: String, default: '', maxlength: 2000 })
  description!: string;

  @Prop({ type: String, match: /^([01]\d|2[0-3]):[0-5]\d$/ })
  time?: string;

  @Prop({ type: Types.Decimal128, validate: {
    validator: (value: Types.Decimal128 | null | undefined) => value == null ||
      (/^\d+(\.\d{1,2})?$/.test(value.toString()) && Number(value.toString()) <= 999999999.99),
    message: 'cost must be a non-negative decimal with up to two decimal places, at most 999999999.99',
  } })
  cost?: Types.Decimal128 | null;

  @Prop({ type: String, match: /^[A-Z]{3}$/ })
  costCurrency?: string | null;

  @Prop({ type: String })
  attractionId?: string;
}

export const ItineraryActivitySchema = SchemaFactory.createForClass(ItineraryActivity);

/** JSON amounts are numbers; persisted amounts remain decimal, without doing floating-point arithmetic. */
export function serializeItineraryActivity(activity: ItineraryActivity) {
  return { ...activity, ...(activity.cost == null ? {} : { cost: Number(activity.cost.toString()) }) };
}
