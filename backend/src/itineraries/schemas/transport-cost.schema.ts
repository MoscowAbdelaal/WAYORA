import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

@Schema({ _id: true, versionKey: false })
export class TransportCost {
  _id!: Types.ObjectId;
  @Prop({ type: String, required: true, trim: true, maxlength: 50 }) mode!: string;
  @Prop({ type: String, required: true }) fromCityId!: string;
  @Prop({ type: String, required: true }) toCityId!: string;
  @Prop({ type: Types.Decimal128, required: true, validate: {
    validator: (value: Types.Decimal128) => /^\d+(\.\d{1,2})?$/.test(value.toString()) && Number(value.toString()) <= 999999999.99,
    message: 'amount must be non-negative, at most 999999999.99 and have at most two decimal places',
  } }) amount!: Types.Decimal128;
  @Prop({ type: String, required: true, match: /^[A-Z]{3}$/ }) currency!: string;
  @Prop({ type: Types.ObjectId, required: true }) dayId!: Types.ObjectId;
}

export const TransportCostSchema = SchemaFactory.createForClass(TransportCost);
export function serializeTransportCost(entry: TransportCost) {
  return { ...entry, amount: Number(entry.amount.toString()) };
}
