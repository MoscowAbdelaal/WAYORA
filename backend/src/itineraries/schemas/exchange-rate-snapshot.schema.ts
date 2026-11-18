import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/** One provider refresh attempt per UTC calendar day, including failures. No TTL on reproducible quotes. */
@Schema({ collection: 'itinerary_exchange_rates', versionKey: false })
export class ExchangeRateSnapshot {
  @Prop({ type: String }) _id!: string;
  @Prop({ type: String, enum: ['fetching', 'ready', 'failed'], required: true }) status!: 'fetching' | 'ready' | 'failed';
  @Prop({ type: String, required: true }) provider!: string;
  @Prop({ type: String, required: true }) baseCurrency!: string;
  @Prop({ type: Date, required: true }) attemptedAt!: Date;
  @Prop({ type: Date }) fetchedAt?: Date;
  @Prop({ type: String }) rateDate?: string;
  @Prop({ type: String }) providerDate?: string;
  @Prop({ type: Map, of: String }) rates?: Record<string, string>;
}
export const ExchangeRateSnapshotSchema = SchemaFactory.createForClass(ExchangeRateSnapshot);
ExchangeRateSnapshotSchema.index({ status: 1, rateDate: -1, fetchedAt: -1 });
