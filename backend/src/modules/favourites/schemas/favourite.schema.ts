import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
export enum FavouriteItemType { Hotel = 'hotel', Itinerary = 'itinerary' }
export type FavouriteDocument = HydratedDocument<Favourite>;
@Schema({ collection: 'favourites', timestamps: true, versionKey: false })
export class Favourite {
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId!: Types.ObjectId;
  @Prop({ type: String, enum: Object.values(FavouriteItemType), required: true }) itemType!: FavouriteItemType;
  @Prop({ type: Types.ObjectId, required: true }) itemId!: Types.ObjectId;
}
export const FavouriteSchema = SchemaFactory.createForClass(Favourite);
FavouriteSchema.index({ userId: 1, itemType: 1, itemId: 1 }, { unique: true });
FavouriteSchema.index({ userId: 1, createdAt: -1 });
