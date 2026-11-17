import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

export const BUDGET_CATEGORIES = ['Food', 'Accommodation', 'In-city Transport', 'Activities'] as const;
export type BudgetCategory = typeof BUDGET_CATEGORIES[number];

@Schema({ _id: true, versionKey: false })
export class BudgetEntry {
  _id!: Types.ObjectId;
  @Prop({ type: String, required: true, enum: BUDGET_CATEGORIES }) category!: BudgetCategory;
  @Prop({ type: Types.Decimal128, required: true, validate: {
    validator: (value: Types.Decimal128) => /^\d+(\.\d{1,2})?$/.test(value.toString()) && Number(value.toString()) <= 999999999.99,
    message: 'amount must be non-negative, at most 999999999.99 and have at most two decimal places',
  } }) amount!: Types.Decimal128;
  @Prop({ type: String, required: true, match: /^[A-Z]{3}$/ }) currency!: string;
}
export const BudgetEntrySchema = SchemaFactory.createForClass(BudgetEntry);
export function serializeBudgetEntry(entry: BudgetEntry) { return { ...entry, amount: Number(entry.amount.toString()) }; }
