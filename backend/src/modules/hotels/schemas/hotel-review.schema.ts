import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type HotelReviewDocument = HydratedDocument<HotelReview>;

/**
 * Read model for guest reviews (HTL-23/HTL-24 are not implemented yet).
 * HTL-02 reads this collection and does not create reviews.
 * Assumed fields, because no review document is defined in the repository: `hotelId`, `rating` (1–5), and `text`.
 */
@Schema({ collection: 'reviews', timestamps: true, versionKey: false })
export class HotelReview {
  @Prop({ type: SchemaTypes.ObjectId, required: true, index: true })
  hotelId!: Types.ObjectId;

  @Prop({ required: true, min: 1, max: 5 })
  rating!: number;

  @Prop({ required: true, trim: true })
  text!: string;
}

export const HotelReviewSchema = SchemaFactory.createForClass(HotelReview);

/** Details page preview. The full paginated list remains GET /api/hotels/:id/reviews (HTL-24). */
export const HOTEL_REVIEW_PREVIEW_LIMIT = 20;
