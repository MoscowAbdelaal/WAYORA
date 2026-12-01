import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

/**
 * Extra-baggage pricing and limit (FLT-08), stored as the airline-wide default on `Airline.baggagePolicy`
 * and optionally as a per-cabin override on `Cabin.extraBaggage`. There is deliberately no weight
 * field: an extra bag always uses its cabin's `maxBaggageWeightKg`, so the two can never drift apart.
 */
@Schema({ _id: false, versionKey: false })
export class ExtraBaggagePolicy {
  /** Price per extra bag in minor units of the platform currency (PAY-04); greater than zero. */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  extraBagPrice!: number;

  /** Assigned by the server from PlatformCurrencyService, never from the client (PAY-04). */
  @Prop({ required: true, uppercase: true, trim: true, match: /^[A-Z]{3}$/ })
  currency!: string;

  /** Extra bags allowed per passenger; 0 means no extra bags may be added. */
  @Prop({ required: true, min: 0, validate: Number.isInteger })
  maxExtraBagsPerPassenger!: number;
}

export const ExtraBaggagePolicySchema = SchemaFactory.createForClass(ExtraBaggagePolicy);
