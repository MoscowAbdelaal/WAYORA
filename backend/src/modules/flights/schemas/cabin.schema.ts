import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { ExtraBaggagePolicy, ExtraBaggagePolicySchema } from '../../airlines/schemas/extra-baggage-policy.schema';
import { CabinType } from '../cabin-type';

/**
 * A cabin category embedded in its flight (FLT-04, database-conventions.md §2). Field names match the
 * FLT-22 seat-hold contract (`cabins.type`, `cabins.totalSeats`, `cabins.bookedSeats`, `cabins.heldSeats`).
 */
@Schema({ _id: true, versionKey: false })
export class Cabin {
  @Prop({ type: String, enum: Object.values(CabinType), required: true })
  type!: CabinType;

  /** Total sellable seats in this cabin; a whole number greater than zero. */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  totalSeats!: number;

  /** Price per seat in minor units (e.g. cents) of the single platform currency (PAY-04). */
  @Prop({ required: true, min: 1, validate: Number.isInteger })
  price!: number;

  /** Persisted with the amount so a later configuration change cannot reinterpret a stored price. */
  @Prop({ type: String, required: true, uppercase: true, trim: true, match: /^[A-Z]{3}$/ })
  currency!: string;

  /** Free checked baggage, as a number of bags (0 allowed). */
  @Prop({ required: true, min: 0, validate: Number.isInteger })
  freeBaggageAllowance!: number;

  /** Maximum weight per bag in kilograms; also the limit for FLT-08 extra bags. */
  @Prop({ required: true, validate: (value: number) => Number.isFinite(value) && value > 0 })
  maxBaggageWeightKg!: number;

  /** Seats in Confirmed bookings; maintained atomically by the booking module (FLT-23). */
  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  bookedSeats!: number;

  /** Seats in unexpired payment holds; maintained atomically by the booking module (FLT-22). */
  @Prop({ default: 0, min: 0, validate: Number.isInteger })
  heldSeats!: number;

  /** Optional per-cabin override of the airline's extra-baggage default (FLT-08); null = use the default. */
  @Prop({ type: ExtraBaggagePolicySchema, default: null })
  extraBaggage!: ExtraBaggagePolicy | null;
}

export const CabinSchema = SchemaFactory.createForClass(Cabin);
