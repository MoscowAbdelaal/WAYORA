import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type BlogLikeDocument = HydratedDocument<BlogLike>;

@Schema({ collection: 'blog_likes', timestamps: true, versionKey: false })
export class BlogLike {
  @Prop({ required: true })
  postId!: string;

  @Prop({ required: true })
  userId!: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const BlogLikeSchema = SchemaFactory.createForClass(BlogLike);
BlogLikeSchema.index({ postId: 1, userId: 1 }, { unique: true });
