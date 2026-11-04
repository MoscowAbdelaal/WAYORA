import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model, Types } from 'mongoose';
import { AuthenticatedUser } from '../auth/auth-session.service';
import { User, UserDocument, UserRole } from '../auth/schemas/user.schema';
import { MediaEntityType, UploadedMediaFile } from '../media/media.constants';
import { MediaUploadService } from '../media/media-upload.service';
import {
  BlogPostResponseDto,
  PaginatedBlogPostsResponseDto,
} from './dto/blog-post-response.dto';
import { CreateBlogPostDto } from './dto/create-blog-post.dto';
import { QueryMyPostsDto, QueryPublishedPostsDto } from './dto/query-blog-posts.dto';
import {
  BlogPost,
  BlogPostDocument,
  BlogPostImage,
  BlogPostStatus,
  MAX_BLOG_POST_IMAGES,
  MAX_BLOG_POST_TAGS,
} from './schemas/blog-post.schema';

@Injectable()
export class BlogPostsService {
  constructor(
    @Optional()
    @InjectModel(BlogPost.name)
    private readonly postModel?: Model<BlogPostDocument>,
    @Optional()
    @InjectModel(User.name)
    private readonly userModel?: Model<UserDocument>,
    @Optional()
    private readonly mediaUploadService?: MediaUploadService,
  ) {}

  async createPost(
    actor: AuthenticatedUser,
    dto: CreateBlogPostDto,
  ): Promise<BlogPostResponseDto> {
    this.assertRegisteredUser(actor);
    const posts = this.requirePostModel();

    const title = dto.title?.trim();
    const body = dto.body?.trim();
    if (!title) {
      this.throwValidationError('title', 'Title is required and must not be empty');
    }
    if (!body) {
      this.throwValidationError('body', 'Body is required and must not be empty');
    }

    const status = dto.status ?? BlogPostStatus.Draft;
    if (!Object.values(BlogPostStatus).includes(status)) {
      this.throwValidationError(
        'status',
        `Status must be one of: ${Object.values(BlogPostStatus).join(', ')}`,
      );
    }

    const tags = this.normalizeAndValidateTags(dto.tags);
    const images = this.normalizeAndValidateImages(dto.images);
    const authorName = await this.resolveAuthorName(actor);
    const publishedAt = status === BlogPostStatus.Published ? new Date() : null;

    const created = await posts.create({
      authorId: actor.id,
      authorName,
      title,
      body,
      status,
      tags,
      images,
      publishedAt,
      likesCount: 0,
      likedBy: [],
      commentsCount: 0,
      isHidden: false,
    });

    return this.toResponseDto(created);
  }

  async publishPost(actor: AuthenticatedUser, postId: string): Promise<BlogPostResponseDto> {
    this.assertRegisteredUser(actor);
    const post = await this.findPostDocumentOrThrow(postId);
    this.assertPostOwnership(actor, post);

    if (post.status !== BlogPostStatus.Published) {
      post.status = BlogPostStatus.Published;
      post.publishedAt = post.publishedAt ?? new Date();
      await post.save();
    }

    return this.toResponseDto(post);
  }

  async findPublishedPosts(
    query: QueryPublishedPostsDto = {},
  ): Promise<PaginatedBlogPostsResponseDto> {
    const posts = this.requirePostModel();
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(50, Math.max(1, query.limit ?? 10));
    const skip = (page - 1) * limit;

    const filter: FilterQuery<BlogPostDocument> = {
      status: BlogPostStatus.Published,
      isHidden: { $ne: true },
    };

    if (query.authorId?.trim()) {
      filter.authorId = query.authorId.trim();
    }

    if (query.tag?.trim()) {
      filter.tags = query.tag.trim().toLowerCase();
    }

    if (query.search?.trim()) {
      const escaped = escapeRegex(query.search.trim());
      const regex = new RegExp(escaped, 'i');
      filter.$or = [{ title: regex }, { body: regex }, { tags: regex }];
    }

    const [items, total] = await Promise.all([
      posts
        .find(filter)
        .sort({ publishedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .exec(),
      posts.countDocuments(filter).exec(),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return {
      posts: items.map((item) => this.toResponseDto(item)),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && total > 0,
      },
    };
  }

  async findPublishedPostById(
    postId: string,
    viewer?: AuthenticatedUser,
  ): Promise<BlogPostResponseDto> {
    const post = await this.findPostDocumentOrThrow(postId);

    if (post.isHidden) {
      throw new NotFoundException('Blog post not found');
    }

    if (post.status === BlogPostStatus.Draft) {
      if (!viewer || viewer.id !== post.authorId) {
        throw new NotFoundException('Blog post not found');
      }
    }

    return this.toResponseDto(post);
  }

  async findMyPosts(
    actor: AuthenticatedUser,
    query: QueryMyPostsDto = {},
  ): Promise<PaginatedBlogPostsResponseDto> {
    this.assertRegisteredUser(actor);
    const posts = this.requirePostModel();

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(50, Math.max(1, query.limit ?? 10));
    const skip = (page - 1) * limit;

    const filter: FilterQuery<BlogPostDocument> = {
      authorId: actor.id,
      isHidden: { $ne: true },
    };

    if (query.status) {
      filter.status = query.status;
    }

    const [items, total] = await Promise.all([
      posts.find(filter).sort({ updatedAt: -1, createdAt: -1 }).skip(skip).limit(limit).exec(),
      posts.countDocuments(filter).exec(),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return {
      posts: items.map((item) => this.toResponseDto(item)),
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && total > 0,
      },
    };
  }

  async attachImagesToPost(
    actor: AuthenticatedUser,
    postId: string,
    files: UploadedMediaFile[],
  ): Promise<BlogPostResponseDto> {
    this.assertRegisteredUser(actor);
    if (!this.mediaUploadService) {
      throw new ServiceUnavailableException('Media upload service is not available');
    }

    const post = await this.findPostDocumentOrThrow(postId);
    this.assertPostOwnership(actor, post);

    if (!files?.length) {
      this.throwValidationError('files', 'At least one image file is required');
    }

    if (post.images.length + files.length > MAX_BLOG_POST_IMAGES) {
      this.throwValidationError(
        'files',
        `A blog post can have at most ${MAX_BLOG_POST_IMAGES} images`,
      );
    }

    const uploadResult = await this.mediaUploadService.upload(
      MediaEntityType.BlogPost,
      post._id.toString(),
      actor.id,
      files,
    );

    const newImages: BlogPostImage[] = uploadResult.images.map((img) => ({
      id: img.id,
      url: img.url,
      mimeType: img.mimeType,
      size: img.size,
    }));

    post.images.push(...newImages);
    await post.save();

    return this.toResponseDto(post);
  }

  assertPostOwnership(actor: AuthenticatedUser, post: Pick<BlogPost, 'authorId'>): void {
    this.assertRegisteredUser(actor);
    if (post.authorId !== actor.id) {
      throw new ForbiddenException('You can only manage your own blog posts');
    }
  }

  private assertRegisteredUser(actor?: AuthenticatedUser): void {
    if (!actor || actor.role !== UserRole.RegisteredUser) {
      throw new ForbiddenException('Only registered users can create or manage blog posts');
    }
  }

  private async findPostDocumentOrThrow(postId: string): Promise<BlogPostDocument> {
    const posts = this.requirePostModel();
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundException('Blog post not found');
    }
    const post = await posts.findById(postId).exec();
    if (!post) {
      throw new NotFoundException('Blog post not found');
    }
    return post;
  }

  private normalizeAndValidateTags(tags?: string[]): string[] {
    if (!tags || tags.length === 0) return [];
    const normalized = Array.from(
      new Set(
        tags
          .map((tag) => (typeof tag === 'string' ? tag.trim().toLowerCase() : ''))
          .filter((tag) => tag.length > 0),
      ),
    );
    if (normalized.length > MAX_BLOG_POST_TAGS) {
      this.throwValidationError(
        'tags',
        `A blog post can have at most ${MAX_BLOG_POST_TAGS} tags`,
      );
    }
    return normalized;
  }

  private normalizeAndValidateImages(images?: BlogPostImage[]): BlogPostImage[] {
    if (!images || images.length === 0) return [];
    if (images.length > MAX_BLOG_POST_IMAGES) {
      this.throwValidationError(
        'images',
        `A blog post can have at most ${MAX_BLOG_POST_IMAGES} images`,
      );
    }
    return images.map((img) => {
      const id = img.id?.trim();
      const url = img.url?.trim();
      if (!id || !url) {
        this.throwValidationError('images', 'Each image must include a valid id and url');
      }
      return {
        id,
        url,
        ...(img.mimeType ? { mimeType: img.mimeType } : {}),
        ...(img.size ? { size: img.size } : {}),
      };
    });
  }

  private async resolveAuthorName(actor: AuthenticatedUser): Promise<string> {
    if (this.userModel && Types.ObjectId.isValid(actor.id)) {
      const user = await this.userModel.findById(actor.id).select('name email').lean().exec();
      if (user?.name?.trim()) {
        return user.name.trim();
      }
    }
    const emailPrefix = actor.email?.split('@')[0]?.trim();
    return emailPrefix || 'Traveler';
  }

  private toResponseDto(post: BlogPostDocument): BlogPostResponseDto {
    const nowIso = new Date().toISOString();
    return {
      id: post._id.toString(),
      author: {
        id: post.authorId,
        name: post.authorName,
      },
      title: post.title,
      body: post.body,
      status: post.status,
      tags: post.tags ?? [],
      images: (post.images ?? []).map((img) => ({
        id: img.id,
        url: img.url,
        ...(img.mimeType ? { mimeType: img.mimeType } : {}),
        ...(img.size ? { size: img.size } : {}),
      })),
      publishedAt: post.publishedAt ? post.publishedAt.toISOString() : null,
      likesCount: post.likesCount ?? 0,
      commentsCount: post.commentsCount ?? 0,
      createdAt: post.createdAt ? post.createdAt.toISOString() : nowIso,
      updatedAt: post.updatedAt ? post.updatedAt.toISOString() : nowIso,
    };
  }

  private requirePostModel(): Model<BlogPostDocument> {
    if (!this.postModel) {
      throw new ServiceUnavailableException('Blog service requires a configured database');
    }
    return this.postModel;
  }

  private throwValidationError(field: string, message: string): never {
    throw new BadRequestException({
      message: [message],
      errors: [{ field, messages: [message] }],
    });
  }
}

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
