import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type BlogPostDocument = HydratedDocument<BlogPost>;

export enum BlogPostStatus {
  Draft = 'Draft',
  Published = 'Published',
}

export const MAX_BLOG_POST_TAGS = 5;
export const MAX_BLOG_POST_IMAGES = 5;
export const MAX_BLOG_TITLE_LENGTH = 150;
export const MAX_BLOG_BODY_LENGTH = 50000;
export const MAX_BLOG_TAG_LENGTH = 30;

@Schema({ _id: false, versionKey: false })
export class BlogPostImage {
  @Prop({ required: true, trim: true })
  id!: string;

  @Prop({ required: true, trim: true })
  url!: string;

  @Prop({ type: String, trim: true })
  mimeType?: string;

  @Prop({ type: Number, min: 1 })
  size?: number;
}

export const BlogPostImageSchema = SchemaFactory.createForClass(BlogPostImage);

@Schema({ collection: 'blog_posts', timestamps: true, versionKey: false })
export class BlogPost {
  @Prop({ required: true, trim: true, index: true })
  authorId!: string;

  @Prop({ required: true, trim: true })
  authorName!: string;

  @Prop({ required: true, trim: true, maxlength: MAX_BLOG_TITLE_LENGTH })
  title!: string;

  @Prop({ required: true, trim: true, maxlength: MAX_BLOG_BODY_LENGTH })
  body!: string;

  @Prop({
    type: String,
    enum: Object.values(BlogPostStatus),
    default: BlogPostStatus.Draft,
    index: true,
  })
  status!: BlogPostStatus;

  @Prop({ type: [String], default: [] })
  tags!: string[];

  @Prop({ type: [BlogPostImageSchema], default: [] })
  images!: BlogPostImage[];

  @Prop({ type: Date, default: null })
  publishedAt?: Date | null;

  @Prop({ type: Number, default: 0, min: 0 })
  likesCount!: number;

  @Prop({ type: [String], default: [] })
  likedBy!: string[];

  @Prop({ type: Number, default: 0, min: 0 })
  commentsCount!: number;

  @Prop({ type: Boolean, default: false, index: true })
  isHidden!: boolean;

  createdAt?: Date;
  updatedAt?: Date;
}

export const BlogPostSchema = SchemaFactory.createForClass(BlogPost);
BlogPostSchema.index({ status: 1, isHidden: 1, publishedAt: -1 });
BlogPostSchema.index({ authorId: 1, status: 1, updatedAt: -1 });
BlogPostSchema.index({ tags: 1, status: 1 });
