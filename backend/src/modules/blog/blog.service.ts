import {
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MediaEntityType, UploadedMediaFile } from '../media/media.constants';
import { MediaUploadService } from '../media/media-upload.service';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import {
  BlogPost,
  BlogPostDocument,
  BlogPostStatus,
} from './schemas/blog-post.schema';
import { CreateBlogPostDto } from './dto/create-blog-post.dto';
import { BlogPostResponseDto } from './dto/blog-post-response.dto';

@Injectable()
export class BlogService {
  constructor(
    private readonly media: MediaUploadService,
    @Optional()
    @InjectModel(BlogPost.name)
    private readonly posts?: Model<BlogPost>,
  ) {}

  async create(
    author: AuthenticatedUser,
    input: CreateBlogPostDto,
    files: UploadedMediaFile[] = [],
  ): Promise<BlogPostResponseDto> {
    const posts = this.requirePosts();
    const postId = new Types.ObjectId();
    const uploaded = files.length
      ? await this.media.upload(
          MediaEntityType.BlogPost,
          postId.toString(),
          author.id,
          files,
        )
      : { images: [] };
    try {
      const post = await posts.create({
        _id: postId,
        title: input.title,
        body: input.body,
        tags: input.tags ?? [],
        status: input.status ?? BlogPostStatus.Draft,
        authorId: author.id,
        images: uploaded.images.map(({ id, url }) => ({ assetId: id, url })),
      });
      return this.toResponse(post);
    } catch (error) {
      await Promise.all(
        uploaded.images.map((image) =>
          this.media
            .removeForEntity(
              image.id,
              MediaEntityType.BlogPost,
              postId.toString(),
            )
            .catch(() => undefined),
        ),
      );
      throw error;
    }
  }

  async findPublished(): Promise<BlogPostResponseDto[]> {
    const posts = this.requirePosts();
    const records = await posts
      .find({ status: BlogPostStatus.Published })
      .sort({ createdAt: -1 })
      .exec();
    return records.map((post) => this.toResponse(post));
  }

  private requirePosts(): Model<BlogPost> {
    if (!this.posts)
      throw new ServiceUnavailableException('The database is not configured');
    return this.posts;
  }

  private toResponse(post: BlogPostDocument): BlogPostResponseDto {
    return {
      id: String(post._id),
      title: post.title,
      body: post.body,
      tags: post.tags,
      status: post.status,
      authorId: post.authorId,
      images: post.images,
      createdAt: post.createdAt as Date,
      updatedAt: post.updatedAt as Date,
    };
  }
}
