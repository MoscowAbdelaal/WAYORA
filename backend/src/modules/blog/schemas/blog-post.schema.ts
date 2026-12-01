import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type BlogPostDocument = HydratedDocument<BlogPost>;

export enum BlogPostStatus {
  Draft = 'Draft',
  Published = 'Published',
}

@Schema({ _id: false, versionKey: false })
export class BlogPostImage {
  @Prop({ required: true })
  assetId!: string;

  @Prop({ required: true })
  url!: string;
}

export const BlogPostImageSchema = SchemaFactory.createForClass(BlogPostImage);

@Schema({ collection: 'blog_posts', timestamps: true, versionKey: false })
export class BlogPost {
  @Prop({ required: true, trim: true, maxlength: 160 })
  title!: string;

  @Prop({ required: true, trim: true })
  body!: string;

  @Prop({ type: [String], default: [] })
  tags!: string[];

  @Prop({ type: [BlogPostImageSchema], default: [] })
  images!: BlogPostImage[];

  @Prop({
    type: String,
    enum: Object.values(BlogPostStatus),
    required: true,
    index: true,
  })
  status!: BlogPostStatus;

  @Prop({ required: true, index: true })
  authorId!: string;

  @Prop({ type: String, default: null, index: true })
  itineraryId?: string | null;

  // Denormalized counters for author summaries; interaction modules update these atomically.
  @Prop({ type: Number, default: 0, min: 0 })
  likeCount!: number;

  @Prop({ type: Number, default: 0, min: 0 })
  commentCount!: number;

  // Soft deletion preserves post identity for future comment/like references.
  @Prop({ type: Date, default: null, index: true })
  deletedAt!: Date | null;

  @Prop({ type: Boolean, default: false, index: true })
  isHidden!: boolean;

  @Prop({ type: Date, default: null })
  hiddenAt!: Date | null;

  @Prop({ type: String, default: null })
  hiddenBy!: string | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const BlogPostSchema = SchemaFactory.createForClass(BlogPost);
BlogPostSchema.index({ status: 1, createdAt: -1 });
BlogPostSchema.index({ authorId: 1, createdAt: -1 });
BlogPostSchema.index({ status: 1, tags: 1, createdAt: -1 });
