import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, SchemaTypes, Types } from 'mongoose';

export type FavouriteDocument = HydratedDocument<Favourite>;

export enum FavouriteType {
  Hotel = 'hotel',
  Itinerary = 'itinerary',
}

@Schema({
  collection: 'favourites',
  timestamps: { createdAt: 'savedAt', updatedAt: false },
  versionKey: false,
})
export class Favourite {
  @Prop({ type: SchemaTypes.ObjectId, required: true, index: true })
  ownerId!: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(FavouriteType), required: true })
  type!: FavouriteType;

  @Prop({ type: SchemaTypes.ObjectId, required: true })
  itemId!: Types.ObjectId;

  savedAt!: Date;
}

export const FavouriteSchema = SchemaFactory.createForClass(Favourite);
FavouriteSchema.index({ ownerId: 1, type: 1, itemId: 1 }, { unique: true });
FavouriteSchema.index({ ownerId: 1, savedAt: -1, _id: -1 });
