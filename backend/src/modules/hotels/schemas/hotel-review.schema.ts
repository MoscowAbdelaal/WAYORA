import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type HotelReviewDocument = HydratedDocument<HotelReview>;

/** One reply from the hotel moderator assigned to the reviewed hotel (HTL-26). */
@Schema({ _id: false })
export class HotelReviewReply {
  @Prop({ required: true, trim: true, maxlength: 1000 })
  text!: string;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  moderatorId!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  createdAt!: Date;
}

export const HotelReviewReplySchema = SchemaFactory.createForClass(HotelReviewReply);

/**
 * One guest review for one completed reservation (HTL-23).
 * HTL-02 reads `hotelId`, `rating`, and `text` for the hotel details preview.
 * `reservationId` is unique, so several rooms on one reservation still produce one review.
 */
@Schema({ collection: 'reviews', timestamps: true, versionKey: false })
export class HotelReview {
  @Prop({ type: SchemaTypes.ObjectId, required: true, index: true })
  hotelId!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, required: true, index: true })
  userId!: Types.ObjectId;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  reservationId!: Types.ObjectId;

  @Prop({ required: true, min: 1, max: 5, validate: Number.isInteger })
  rating!: number;

  /** Optional. Empty when the guest rates the stay without writing a review. */
  @Prop({ type: String, default: '', trim: true, maxlength: 1000 })
  text!: string;

  /** One hotel-moderator reply (HTL-26). Null until the assigned moderator replies. */
  @Prop({ type: HotelReviewReplySchema, default: null })
  reply!: HotelReviewReply | null;

  @Prop({ type: Boolean, default: false, index: true })
  isHidden!: boolean;

  @Prop({ type: Date, default: null })
  hiddenAt!: Date | null;

  @Prop({ type: String, default: null })
  hiddenBy!: string | null;
}

export const HotelReviewSchema = SchemaFactory.createForClass(HotelReview);
HotelReviewSchema.index(
  { reservationId: 1 },
  { unique: true, partialFilterExpression: { reservationId: { $type: 'objectId' } } },
);

/** Details page preview. The full paginated list remains GET /api/hotels/:id/reviews (HTL-24). */
export const HOTEL_REVIEW_PREVIEW_LIMIT = 20;
