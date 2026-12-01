import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ _id: false, versionKey: false })
export class CancellationTier {
  /** Whole days before departure (>= 0); unique within the policy. */
  @Prop({ required: true, min: 0, validate: Number.isInteger })
  daysBeforeDeparture!: number;

  /** Share of the paid amount refunded when this tier applies; 0-100 inclusive, decimals allowed. */
  @Prop({ required: true, min: 0, max: 100 })
  refundPercentage!: number;
}

export const CancellationTierSchema = SchemaFactory.createForClass(CancellationTier);

/**
 * An airline's cancellation policy for user-initiated booking cancellations (FLT-09). Tiers are
 * stored sorted by threshold. `version` increases on every save so bookings can record exactly which
 * policy they were made under (see CancellationPolicySnapshot).
 */
@Schema({ _id: false, versionKey: false })
export class CancellationPolicy {
  @Prop({ type: [CancellationTierSchema], default: [] })
  tiers!: CancellationTier[];

  @Prop({ required: true, min: 1, validate: Number.isInteger })
  version!: number;

  @Prop({ type: Date, required: true })
  updatedAt!: Date;
}

export const CancellationPolicySchema = SchemaFactory.createForClass(CancellationPolicy);
