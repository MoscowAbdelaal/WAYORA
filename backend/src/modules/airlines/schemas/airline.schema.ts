import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { ProviderStatus } from '../../../common/provider-status';
import { CancellationPolicy, CancellationPolicySchema } from './cancellation-policy.schema';
import { ExtraBaggagePolicy, ExtraBaggagePolicySchema } from './extra-baggage-policy.schema';

export type AirlineDocument = HydratedDocument<Airline>;

/** Reference to the GEN-08 media asset holding the airline logo. */
@Schema({ _id: false, versionKey: false })
export class AirlineLogo {
  @Prop({ required: true })
  assetId!: string;

  @Prop({ required: true })
  url!: string;
}

export const AirlineLogoSchema = SchemaFactory.createForClass(AirlineLogo);

/** Airline profile managed by administrators (create) and its assigned airline moderators (edit) — FLT-01. */
@Schema({ collection: 'airlines', timestamps: true, versionKey: false })
export class Airline {
  @Prop({ required: true, trim: true })
  name!: string;

  /** Two-character IATA airline designator, stored uppercase and unique across airlines. */
  @Prop({ required: true, unique: true, uppercase: true, trim: true })
  code!: string;

  @Prop({ type: AirlineLogoSchema, required: true })
  logo!: AirlineLogo;

  @Prop({ type: String, enum: Object.values(ProviderStatus), default: ProviderStatus.Active, index: true })
  status!: ProviderStatus;

  /** User-cancellation refund tiers (FLT-09). Null until the airline saves a policy (0% refunds). */
  @Prop({ type: CancellationPolicySchema, default: null })
  cancellationPolicy!: CancellationPolicy | null;

  /** Airline-wide extra-baggage default (FLT-08); individual cabins may override it. Null until set. */
  @Prop({ type: ExtraBaggagePolicySchema, default: null })
  baggagePolicy!: ExtraBaggagePolicy | null;
}

export const AirlineSchema = SchemaFactory.createForClass(Airline);
