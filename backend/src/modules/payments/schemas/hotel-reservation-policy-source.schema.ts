import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

/** Read projection of the pending reservation contract shared with HTL-16/18. */
@Schema({ collection: 'hotel_reservations', autoCreate: false, autoIndex: false })
export class HotelReservationPolicySource {
  @Prop({ type: Types.ObjectId })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  hotelId!: Types.ObjectId;

  @Prop({ type: String })
  status!: string;

  @Prop({ type: Date })
  holdExpiresAt!: Date | null;
}

export const HotelReservationPolicySourceSchema = SchemaFactory.createForClass(
  HotelReservationPolicySource,
);
