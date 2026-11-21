import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type AdminAuditLogDocument = HydratedDocument<AdminAuditLog>;

export enum AdminAuditAction {
  AccountSuspended = 'account_suspended',
  AccountReactivated = 'account_reactivated',
  ProviderDeactivated = 'provider_deactivated',
  ProviderReactivated = 'provider_reactivated',
  ContentHidden = 'content_hidden',
  ContentDeleted = 'content_deleted',
  ContentReportDismissed = 'content_report_dismissed',
}

export enum AdminAuditTargetType {
  Account = 'account',
  Airline = 'airline',
  Hotel = 'hotel',
  BlogPost = 'blog_post',
  BlogComment = 'blog_comment',
  HotelReview = 'hotel_review',
  Itinerary = 'itinerary',
  ContentReport = 'content_report',
}

/** Append-only record of administrator controls; no update or delete route is exposed. */
@Schema({ collection: 'admin_audit_logs', timestamps: { createdAt: 'occurredAt', updatedAt: false }, versionKey: false })
export class AdminAuditLog {
  occurredAt!: Date;

  @Prop({ required: true, trim: true, index: true })
  actorId!: string;

  @Prop({ type: String, enum: Object.values(AdminAuditAction), required: true, index: true })
  action!: AdminAuditAction;

  @Prop({ type: String, enum: Object.values(AdminAuditTargetType), required: true })
  targetType!: AdminAuditTargetType;

  @Prop({ required: true, trim: true, index: true })
  targetId!: string;
}

export const AdminAuditLogSchema = SchemaFactory.createForClass(AdminAuditLog);
AdminAuditLogSchema.index({ occurredAt: -1, _id: -1 });
