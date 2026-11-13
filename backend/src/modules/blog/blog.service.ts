import {
  Injectable,
  BadRequestException,
  NotFoundException,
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
import { BlogPostDetailResponseDto } from './dto/blog-post-detail-response.dto';
import { ListPublishedPostsQueryDto } from './dto/list-published-posts-query.dto';
import { UpdateBlogPostDto } from './dto/update-blog-post.dto';
import { ListMyPostsQueryDto } from './dto/list-my-posts-query.dto';
import { BlogPostSummaryDto } from './dto/blog-post-list-response.dto';
import { BlogComment, BlogCommentDocument } from './schemas/blog-comment.schema';
import { CreateBlogCommentDto } from './dto/create-blog-comment.dto';
import { UpdateBlogCommentDto } from './dto/update-blog-comment.dto';
import { BlogCommentResponseDto } from './dto/blog-comment-response.dto';
import { BlogLike } from './schemas/blog-like.schema';
import { BlogPostLikeResponseDto } from './dto/blog-post-like-response.dto';

@Injectable()
export class BlogService {
  constructor(
    private readonly media: MediaUploadService,
    @Optional()
    @InjectModel(BlogPost.name)
    private readonly posts?: Model<BlogPost>,
    @Optional()
    @InjectModel(BlogComment.name)
    private readonly comments?: Model<BlogComment>,
    @Optional()
    @InjectModel(BlogLike.name)
    private readonly likes?: Model<BlogLike>,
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

  async findPublished(query: ListPublishedPostsQueryDto) {
    const posts = this.requirePosts();
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const filter = {
      status: BlogPostStatus.Published,
      deletedAt: null,
      ...(query.tag
        ? { tags: new RegExp(`^${escapeRegExp(query.tag)}$`, 'i') }
        : {}),
    };
    const [records, total] = await Promise.all([
      posts
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      posts.countDocuments(filter).exec(),
    ]);
    return {
      items: records.map((post) => this.toResponse(post)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findPublishedById(id: string): Promise<BlogPostDetailResponseDto> {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Published post not found');
    }
    const post = await this.requirePosts()
      .findOne({
        _id: new Types.ObjectId(id),
        status: BlogPostStatus.Published,
        deletedAt: null,
      })
      .exec();
    if (!post) throw new NotFoundException('Published post not found');
    const comments = await this.loadComments(String(post._id));
    return { ...this.toResponse(post), comments };
  }

  async createComment(
    postId: string,
    author: AuthenticatedUser,
    input: CreateBlogCommentDto,
  ): Promise<BlogCommentResponseDto> {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundException('Published post not found');
    }
    const posts = this.requirePosts();
    const id = new Types.ObjectId(postId);
    const post = await posts
      .findOne({ _id: id, status: BlogPostStatus.Published, deletedAt: null })
      .exec();
    if (!post) throw new NotFoundException('Published post not found');

    const comments = this.requireComments();
    const comment = await comments.create({
      postId: String(post._id),
      authorId: author.id,
      content: input.content,
    });
    try {
      const result = await posts
        .updateOne(
          { _id: id, status: BlogPostStatus.Published, deletedAt: null },
          { $inc: { commentCount: 1 } },
        )
        .exec();
      if (result.matchedCount === 0) {
        throw new NotFoundException('Published post not found');
      }
    } catch (error) {
      await comments.deleteOne({ _id: comment._id }).exec().catch(() => null);
      throw error;
    }
    return this.toCommentResponse(comment);
  }

  async findComments(postId: string): Promise<BlogCommentResponseDto[]> {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundException('Published post not found');
    }
    const post = await this.requirePosts()
      .findOne({
        _id: new Types.ObjectId(postId),
        status: BlogPostStatus.Published,
        deletedAt: null,
      })
      .exec();
    if (!post) throw new NotFoundException('Published post not found');
    return this.loadComments(String(post._id));
  }

  async updateComment(
    commentId: string,
    author: AuthenticatedUser,
    input: UpdateBlogCommentDto,
  ): Promise<BlogCommentResponseDto> {
    if (!Types.ObjectId.isValid(commentId)) {
      throw new NotFoundException('Comment not found');
    }
    const comment = await this.requireComments()
      .findOneAndUpdate(
        { _id: new Types.ObjectId(commentId), authorId: author.id },
        { $set: { content: input.content } },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
    if (!comment) throw new NotFoundException('Comment not found');
    return this.toCommentResponse(comment);
  }

  async deleteComment(
    commentId: string,
    author: AuthenticatedUser,
  ): Promise<void> {
    if (!Types.ObjectId.isValid(commentId)) {
      throw new NotFoundException('Comment not found');
    }
    const comments = this.requireComments();
    const posts = this.requirePosts();
    const comment = await comments
      .findOneAndDelete({
        _id: new Types.ObjectId(commentId),
        authorId: author.id,
      })
      .exec();
    if (!comment) throw new NotFoundException('Comment not found');

    if (Types.ObjectId.isValid(comment.postId)) {
      try {
        await posts
          .updateOne(
            {
              _id: new Types.ObjectId(comment.postId),
              commentCount: { $gt: 0 },
            },
            { $inc: { commentCount: -1 } },
          )
          .exec();
      } catch (error) {
        await comments
          .create({
            _id: comment._id,
            postId: comment.postId,
            authorId: comment.authorId,
            content: comment.content,
            createdAt: comment.createdAt,
            updatedAt: comment.updatedAt,
          })
          .catch(() => null);
        throw error;
      }
    }
  }

  private async loadComments(postId: string): Promise<BlogCommentResponseDto[]> {
    const records = await this.requireComments()
      .find({ postId })
      .sort({ createdAt: 1, _id: 1 })
      .exec();
    return records.map((comment) => this.toCommentResponse(comment));
  }

  private requireComments(): Model<BlogComment> {
    if (!this.comments)
      throw new ServiceUnavailableException('The database is not configured');
    return this.comments;
  }

  private toCommentResponse(
    comment: BlogCommentDocument,
  ): BlogCommentResponseDto {
    return {
      id: String(comment._id),
      postId: comment.postId,
      authorId: comment.authorId,
      content: comment.content,
      createdAt: comment.createdAt as Date,
      ...(comment.updatedAt ? { updatedAt: comment.updatedAt as Date } : {}),
    };
  }

  async likePost(
    postId: string,
    user: AuthenticatedUser,
  ): Promise<BlogPostLikeResponseDto> {
    const id = this.parsePublishedPostId(postId);
    const posts = this.requirePosts();
    const postFilter = {
      _id: id,
      status: BlogPostStatus.Published,
      deletedAt: null,
    };
    const post = await posts.findOne(postFilter).exec();
    if (!post) throw new NotFoundException('Published post not found');

    const likes = this.requireLikes();
    const likeKey = { postId: String(id), userId: user.id };
    let inserted = false;
    try {
      const result = await likes
        .updateOne(likeKey, { $setOnInsert: likeKey }, { upsert: true })
        .exec();
      inserted = result.upsertedCount === 1;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      // The unique compound index resolves simultaneous first-like requests.
    }

    if (!inserted) {
      const current = await posts.findOne(postFilter).exec();
      if (!current) throw new NotFoundException('Published post not found');
      return { liked: true, likeCount: current.likeCount ?? 0 };
    }

    let updated;
    try {
      updated = await posts
        .findOneAndUpdate(postFilter, { $inc: { likeCount: 1 } }, {
          returnDocument: 'after',
        })
        .exec();
    } catch (error) {
      await likes.deleteOne(likeKey).exec().catch(() => null);
      throw error;
    }
    if (!updated) {
      await likes.deleteOne(likeKey).exec();
      throw new NotFoundException('Published post not found');
    }
    return { liked: true, likeCount: updated.likeCount ?? 1 };
  }

  async unlikePost(
    postId: string,
    user: AuthenticatedUser,
  ): Promise<BlogPostLikeResponseDto> {
    const id = this.parsePublishedPostId(postId);
    const posts = this.requirePosts();
    const postFilter = {
      _id: id,
      status: BlogPostStatus.Published,
      deletedAt: null,
    };
    const post = await posts.findOne(postFilter).exec();
    if (!post) throw new NotFoundException('Published post not found');

    const likes = this.requireLikes();
    const likeKey = { postId: String(id), userId: user.id };
    const result = await likes.deleteOne(likeKey).exec();
    if (result.deletedCount === 1) {
      try {
        const updated = await posts
          .findOneAndUpdate(
            { _id: id },
            { $inc: { likeCount: -1 } },
            { returnDocument: 'after' },
          )
          .exec();
        if (!updated) throw new NotFoundException('Post not found');
        return { liked: false, likeCount: Math.max(updated.likeCount ?? 0, 0) };
      } catch (error) {
        await likes
          .updateOne(likeKey, { $setOnInsert: likeKey }, { upsert: true })
          .exec()
          .catch(() => null);
        throw error;
      }
    }
    const current = await posts.findOne(postFilter).exec();
    if (!current) throw new NotFoundException('Published post not found');
    return { liked: false, likeCount: current.likeCount ?? 0 };
  }

  private parsePublishedPostId(postId: string): Types.ObjectId {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundException('Published post not found');
    }
    return new Types.ObjectId(postId);
  }

  private requireLikes(): Model<BlogLike> {
    if (!this.likes)
      throw new ServiceUnavailableException('The database is not configured');
    return this.likes;
  }

  async listMine(author: AuthenticatedUser, query: ListMyPostsQueryDto) {
    const posts = this.requirePosts();
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const filter = { authorId: author.id, deletedAt: null };
    const [records, total] = await Promise.all([
      posts
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<BlogPostSummaryRecord[]>()
        .exec(),
      posts.countDocuments(filter).exec(),
    ]);
    return {
      items: records.map((post) => this.toSummary(post)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findPublishedByTag(tag: string, query: ListMyPostsQueryDto) {
    const normalizedTag = tag.trim();
    if (!normalizedTag || normalizedTag.length > 30) {
      throw new BadRequestException('tag must contain 1 to 30 characters');
    }
    const posts = this.requirePosts();
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const filter = {
      status: BlogPostStatus.Published,
      deletedAt: null,
      tags: new RegExp(`^${escapeRegExp(normalizedTag)}$`, 'i'),
    };
    const [records, total] = await Promise.all([
      posts
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      posts.countDocuments(filter).exec(),
    ]);
    return {
      items: records.map((post) => this.toResponse(post)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async update(
    id: string,
    author: AuthenticatedUser,
    input: UpdateBlogPostDto,
  ) {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Post not found');
    const updates: Partial<BlogPost> = {};
    if (input.title !== undefined) updates.title = input.title;
    if (input.body !== undefined) updates.body = input.body;
    if (input.tags !== undefined) updates.tags = input.tags;
    if (Object.keys(updates).length === 0) {
      throw new BadRequestException(
        'At least one supported post field must be provided',
      );
    }
    const post = await this.requirePosts()
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), authorId: author.id, deletedAt: null },
        { $set: updates },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
    if (!post) throw new NotFoundException('Post not found');
    return this.toResponse(post);
  }

  async delete(id: string, author: AuthenticatedUser): Promise<void> {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Post not found');
    const result = await this.requirePosts()
      .updateOne(
        { _id: new Types.ObjectId(id), authorId: author.id, deletedAt: null },
        { $set: { deletedAt: new Date() } },
      )
      .exec();
    if (result.matchedCount === 0)
      throw new NotFoundException('Post not found');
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
      likeCount: post.likeCount ?? 0,
      commentCount: post.commentCount ?? 0,
    };
  }

  private toSummary(post: BlogPostSummaryRecord): BlogPostSummaryDto {
    return {
      id: String(post._id),
      title: post.title,
      status: post.status,
      createdAt: post.createdAt,
      likeCount: post.likeCount ?? 0,
      commentCount: post.commentCount ?? 0,
    };
  }
}

interface BlogPostSummaryRecord {
  _id: Types.ObjectId | string;
  title: string;
  status: BlogPostStatus;
  createdAt: Date;
  likeCount?: number;
  commentCount?: number;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}
