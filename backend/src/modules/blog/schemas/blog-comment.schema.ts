import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type BlogCommentDocument = HydratedDocument<BlogComment>;

@Schema({ collection: 'blog_comments', timestamps: true, versionKey: false })
export class BlogComment {
  @Prop({ required: true, index: true })
  postId!: string;

  @Prop({ required: true, index: true })
  authorId!: string;

  @Prop({ required: true, trim: true, minlength: 1, maxlength: 500 })
  content!: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const BlogCommentSchema = SchemaFactory.createForClass(BlogComment);
BlogCommentSchema.index({ postId: 1, createdAt: 1, _id: 1 });
