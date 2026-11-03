import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { MediaEntityType } from '../media.constants';

export enum MediaAssetStatus {
  Pending = 'pending',
  Ready = 'ready',
}

@Schema({ collection: 'media_assets', timestamps: true, versionKey: false })
export class MediaAsset {
  @Prop({ type: String, enum: Object.values(MediaEntityType), required: true })
  entityType!: MediaEntityType;

  @Prop({ required: true, trim: true })
  entityId!: string;

  @Prop({ required: true, trim: true })
  ownerId!: string;

  @Prop({ required: true, unique: true })
  storageName!: string;

  @Prop({ required: true })
  mimeType!: string;

  @Prop({ required: true, min: 1, max: 5 * 1024 * 1024 })
  size!: number;

  @Prop({ required: true })
  url!: string;

  @Prop({ required: true, min: 0, max: 4 })
  slot!: number;

  @Prop({ type: String, enum: Object.values(MediaAssetStatus), default: MediaAssetStatus.Pending })
  status!: MediaAssetStatus;

  @Prop({ type: Date })
  pendingUntil?: Date;
}

export const MediaAssetSchema = SchemaFactory.createForClass(MediaAsset);
MediaAssetSchema.index({ entityType: 1, entityId: 1, slot: 1 }, { unique: true });
MediaAssetSchema.index({ entityType: 1, entityId: 1, status: 1 });
MediaAssetSchema.index({ pendingUntil: 1 }, { expireAfterSeconds: 0 });
