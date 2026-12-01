import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { ProviderStatus } from '../../../common/provider-status';
import { HOTEL_CLOCK_TIME } from '../dto/hotel-fields';

/** Refund tier counted before check-in. HTL-10 writes these; HTL-02 only reads them. */
@Schema({ _id: false, versionKey: false })
export class HotelCancellationTier {
  @Prop({ required: true, min: 0, validate: Number.isInteger })
  daysBeforeCheckIn!: number;

  @Prop({ required: true, min: 0, max: 100 })
  refundPercentage!: number;
}

export const HotelCancellationTierSchema = SchemaFactory.createForClass(HotelCancellationTier);

@Schema({ _id: false, versionKey: false })
export class HotelCancellationPolicy {
  @Prop({ required: true, min: 1, default: 1 })
  version!: number;

  @Prop({ type: [HotelCancellationTierSchema], required: true, default: [] })
  tiers!: HotelCancellationTier[];
}

export const HotelCancellationPolicySchema = SchemaFactory.createForClass(HotelCancellationPolicy);

export type HotelDocument = HydratedDocument<Hotel>;

/** Reference to a GEN-08 media asset holding one hotel photo. */
@Schema({ _id: false, versionKey: false })
export class HotelPhoto {
  @Prop({ required: true })
  assetId!: string;

  @Prop({ required: true })
  url!: string;
}

export const HotelPhotoSchema = SchemaFactory.createForClass(HotelPhoto);

/**
 * Hotel profile managed by administrators (create) and the assigned hotel moderator (edit) — HTL-01.
 * Collection name stays `hotels` so ACC-13 and ACC-15 can keep looking profiles up by `_id`.
 */
@Schema({ collection: 'hotels', timestamps: true, versionKey: false })
export class Hotel {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, trim: true })
  address!: string;

  /** Canonical Cities.csv city_id. The display name is resolved from the seeded cities collection. */
  @Prop({ required: true, trim: true })
  cityId!: string;

  /** Canonical Countries.csv code. Must be the seeded country of `cityId`. */
  @Prop({ required: true, trim: true, uppercase: true })
  countryCode!: string;

  @Prop({ required: true, trim: true })
  description!: string;

  @Prop({ type: [HotelPhotoSchema], required: true })
  photos!: HotelPhoto[];

  @Prop({ required: true, min: 1, max: 5 })
  starClassification!: number;

  @Prop({ type: [String], required: true })
  amenities!: string[];

  /** Local clock time `HH:mm`. Null until the assigned moderator saves it (HTL-09). */
  @Prop({ type: String, default: null, validate: optionalClockTime })
  checkInTime!: string | null;

  /** Local clock time `HH:mm`. Null until the assigned moderator saves it (HTL-09). */
  @Prop({ type: String, default: null, validate: optionalClockTime })
  checkOutTime!: string | null;

  /** Null until the hotel saves cancellation tiers (HTL-10). */
  @Prop({ type: HotelCancellationPolicySchema, default: null })
  cancellationPolicy!: HotelCancellationPolicy | null;

  /** ACC-15 provider status. Not accepted from HTL-01 create or edit requests. */
  @Prop({ type: String, enum: Object.values(ProviderStatus), default: ProviderStatus.Active, index: true })
  status!: ProviderStatus;

  /**
   * Rewritten from the reviews collection when a review is created, edited, or deleted (HTL-23).
   * Null when the hotel has no reviews. Public hotel details still aggregate the same reviews.
   */
  @Prop({ type: Number, default: null })
  averageRating!: number | null;

  @Prop({ type: Number, default: 0, min: 0 })
  reviewCount!: number;
}

export const HotelSchema = SchemaFactory.createForClass(Hotel);
HotelSchema.index({ status: 1, cityId: 1 });
HotelSchema.index({ status: 1, countryCode: 1 });

function optionalClockTime(value: unknown): boolean {
  return value == null || (typeof value === 'string' && HOTEL_CLOCK_TIME.test(value));
}
