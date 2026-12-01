import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { MODERATABLE_CONTENT_TYPES } from '../../admin/dto/moderate-content.dto';
import type { ModeratableContentType } from '../../admin/dto/moderate-content.dto';

export type ContentReportDocument = HydratedDocument<ContentReport>;

export enum ReportStatus {
  Open = 'Open',
  Resolved = 'Resolved',
  Dismissed = 'Dismissed',
  Hidden = 'Hidden',
  Deleted = 'Deleted',
}

@Schema({ collection: 'content_reports', timestamps: true, versionKey: false })
export class ContentReport {
  @Prop({ required: true, index: true })
  reporterId!: string;

  @Prop({
    type: String,
    enum: MODERATABLE_CONTENT_TYPES,
    required: true,
    index: true,
  })
  contentType!: ModeratableContentType;

  @Prop({ required: true, index: true })
  contentId!: string;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 1000 })
  reason!: string;

  @Prop({
    type: String,
    enum: Object.values(ReportStatus),
    default: ReportStatus.Open,
    index: true,
  })
  status!: ReportStatus;

  @Prop({ type: Date, default: null })
  resolvedAt!: Date | null;

  @Prop({ type: String, default: null })
  resolvedBy!: string | null;

  @Prop({ type: String, default: null })
  resolutionAction!: string | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const ContentReportSchema = SchemaFactory.createForClass(ContentReport);

// Compound unique index enforces that each user can report a given content item at most once (GEN-09).
ContentReportSchema.index(
  { reporterId: 1, contentType: 1, contentId: 1 },
  { unique: true },
);

ContentReportSchema.index({ status: 1, createdAt: -1, _id: -1 });
ContentReportSchema.index({ contentType: 1, contentId: 1 });
