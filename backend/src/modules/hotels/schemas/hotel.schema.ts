import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { ProviderStatus } from '../../../common/provider-status';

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

  /** ACC-15 provider status. Not accepted from HTL-01 create or edit requests. */
  @Prop({ type: String, enum: Object.values(ProviderStatus), default: ProviderStatus.Active, index: true })
  status!: ProviderStatus;
}

export const HotelSchema = SchemaFactory.createForClass(Hotel);
