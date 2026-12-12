import {
  Injectable,
  BadRequestException,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  MAX_IMAGES_PER_ENTITY,
  MediaEntityType,
  UploadedMediaFile,
} from '../media/media.constants';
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
import { AccountStatus, User } from '../auth/schemas/user.schema';
import { publicAuthorLabel } from '../users/deactivation-integration';
import {
  Itinerary,
  ItineraryDocument,
} from '../../itineraries/schemas/itinerary.schema';
import {
  AttachBlogItineraryDto,
  BlogPostItinerarySummaryDto,
} from './dto/attach-blog-itinerary.dto';
import {
  AuthorProfileQueryDto,
  AuthorProfileResponseDto,
  PublicAuthorItinerarySummaryDto,
} from './dto/author-profile.dto';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  paginationMetadata,
} from '../../common/pagination/pagination';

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
    @Optional()
    @InjectModel(User.name)
    private readonly users?: Model<User>,
    @Optional()
    @InjectModel(Itinerary.name)
    private readonly itineraries?: Model<ItineraryDocument>,
  ) {}

  async create(
    author: AuthenticatedUser,
    input: CreateBlogPostDto,
    files: UploadedMediaFile[] = [],
  ): Promise<BlogPostResponseDto> {
    const posts = this.requirePosts();
    const attachedItinerary =
      input.itineraryId !== undefined
        ? await this.validateOwnedItinerary(input.itineraryId, author)
        : undefined;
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
        ...(attachedItinerary
          ? { itineraryId: String(attachedItinerary._id) }
          : {}),
        images: uploaded.images.map(({ id, url }) => ({ assetId: id, url })),
      });
      return this.toResponse(
        post,
        undefined,
        attachedItinerary
          ? this.toItinerarySummary(attachedItinerary)
          : undefined,
      );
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
    const rawSearch = query.search ?? query.q ?? query.keyword;
    if (rawSearch !== undefined) {
      return this.searchPublished(query);
    }
    const posts = this.requirePosts();
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const deactivatedAuthorIds = await this.findDeactivatedAuthorIds();
    const filter = {
      status: BlogPostStatus.Published,
      deletedAt: null,
      isHidden: { $ne: true },
      ...(deactivatedAuthorIds.length ? { authorId: { $nin: deactivatedAuthorIds } } : {}),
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
    const [authorMap, itineraryMap] = await Promise.all([
      this.resolveAuthorNames(records),
      this.resolvePublicItineraries(records),
    ]);
    return {
      items: records.map((post) =>
        this.toResponse(
          post,
          authorMap.get(post.authorId),
          post.itineraryId
            ? (itineraryMap.get(post.itineraryId) ?? null)
            : undefined,
        ),
      ),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async searchPublished(query: ListPublishedPostsQueryDto) {
    const posts = this.requirePosts();
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const rawSearch = query.search ?? query.q ?? query.keyword;
    const searchKeyword = rawSearch?.trim();
    if (rawSearch !== undefined && (!searchKeyword || searchKeyword.length > 100)) {
      throw new BadRequestException(
        'search keyword must contain 1 to 100 characters',
      );
    }

    const keywordRegex = searchKeyword
      ? new RegExp(escapeRegExp(searchKeyword), 'i')
      : undefined;
    const deactivatedAuthorIds = await this.findDeactivatedAuthorIds();
    const matchingAuthors = keywordRegex
      ? await this.findUsers({ name: keywordRegex })
      : [];
    const matchingAuthorIds = matchingAuthors.map((user) => String(user._id));

    const filter: Record<string, unknown> = {
      status: BlogPostStatus.Published,
      deletedAt: null,
      isHidden: { $ne: true },
      ...(deactivatedAuthorIds.length ? { authorId: { $nin: deactivatedAuthorIds } } : {}),
      ...(query.tag
        ? { tags: new RegExp(`^${escapeRegExp(query.tag)}$`, 'i') }
        : {}),
      ...(keywordRegex
        ? {
            $or: [
              { title: keywordRegex },
              { tags: keywordRegex },
              ...(matchingAuthorIds.length > 0
                ? [{ authorId: { $in: matchingAuthorIds } }]
                : []),
            ],
          }
        : {}),
    };

    const records = await this.findMatchingPosts(posts, filter);
    const publishedRecords = records.filter(
      (post) =>
        post.status === BlogPostStatus.Published &&
        (post.deletedAt === null || post.deletedAt === undefined),
    );
    const ranked = [...publishedRecords].sort(
      comparePostsByInteractionAndRecency,
    );
    const total = ranked.length;
    const paged = ranked.slice((page - 1) * limit, page * limit);
    const [authorMap, itineraryMap] = await Promise.all([
      this.resolveAuthorNames(paged, matchingAuthors),
      this.resolvePublicItineraries(paged),
    ]);

    return {
      items: paged.map((post) =>
        this.toResponse(
          post,
          authorMap.get(post.authorId),
          post.itineraryId
            ? (itineraryMap.get(post.itineraryId) ?? null)
            : undefined,
        ),
      ),
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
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
        isHidden: { $ne: true },
      })
      .exec();
    if (!post) throw new NotFoundException('Published post not found');
    if (await this.isDeactivatedAuthor(post.authorId)) {
      throw new NotFoundException('Published post not found');
    }
    const [comments, attachedItinerary] = await Promise.all([
      this.loadComments(String(post._id)),
      post.itineraryId !== undefined && post.itineraryId !== null
        ? this.resolvePublicItinerary(post.itineraryId)
        : Promise.resolve(undefined),
    ]);
    return {
      ...this.toResponse(post, undefined, attachedItinerary),
      comments,
    };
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
      .findOne({
        _id: id,
        status: BlogPostStatus.Published,
        deletedAt: null,
        isHidden: { $ne: true },
      })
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
          { _id: id, status: BlogPostStatus.Published, deletedAt: null, isHidden: { $ne: true } },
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
    return this.toCommentResponse(comment, author.name);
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
        isHidden: { $ne: true },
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
    return this.toCommentResponse(comment, author.name);
  }

  async findOwnedComment(commentId: string, author: AuthenticatedUser): Promise<BlogCommentResponseDto> {
    if (!Types.ObjectId.isValid(commentId)) throw new NotFoundException('Comment not found');
    const comment = await this.requireComments()
      .findOne({ _id: new Types.ObjectId(commentId), authorId: author.id })
      .exec();
    if (!comment) throw new NotFoundException('Comment not found');
    return this.toCommentResponse(comment, author.name);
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
      .find({ postId, isHidden: { $ne: true } })
      .sort({ createdAt: 1, _id: 1 })
      .exec();
    const authorNames = await this.resolveCommentAuthorNames(records);
    return records.map((comment) => this.toCommentResponse(comment, authorNames.get(comment.authorId)));
  }

  private requireComments(): Model<BlogComment> {
    if (!this.comments)
      throw new ServiceUnavailableException('The database is not configured');
    return this.comments;
  }

  private toCommentResponse(
    comment: BlogCommentDocument,
    authorName?: string,
  ): BlogCommentResponseDto {
    return {
      id: String(comment._id),
      postId: comment.postId,
      authorId: comment.authorId,
      authorName: authorName ?? 'Deleted user',
      content: comment.content,
      createdAt: comment.createdAt as Date,
      ...(comment.updatedAt ? { updatedAt: comment.updatedAt as Date } : {}),
    };
  }

  private async findDeactivatedAuthorIds(): Promise<string[]> {
    if (!this.users) return [];
    const users = await this.findUsers({ status: AccountStatus.Deactivated }, '_id status');
    return users
      .filter((user) => user.status === AccountStatus.Deactivated)
      .map((user) => String(user._id));
  }

  private async isDeactivatedAuthor(authorId: string): Promise<boolean> {
    if (!this.users || !Types.ObjectId.isValid(authorId)) return false;
    const user = await this.users
      .findOne({ _id: new Types.ObjectId(authorId) })
      .select('status')
      .lean()
      .exec() as { status?: AccountStatus } | null;
    return user?.status === AccountStatus.Deactivated;
  }

  private async resolveCommentAuthorNames(comments: BlogCommentDocument[]): Promise<Map<string, string>> {
    const names = new Map<string, string>();
    if (!this.users || comments.length === 0) return names;
    const ids = [...new Set(comments.map((comment) => comment.authorId).filter(Types.ObjectId.isValid))]
      .map((id) => new Types.ObjectId(id));
    if (ids.length === 0) return names;
    const users = await this.users
      .find({ _id: { $in: ids } })
      .select('_id name status')
      .lean()
      .exec() as Array<{ _id: Types.ObjectId; name: string; status?: AccountStatus }>;
    for (const user of users) names.set(user._id.toString(), publicAuthorLabel(user.name, user.status));
    for (const comment of comments) if (!names.has(comment.authorId)) names.set(comment.authorId, 'Deleted user');
    return names;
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
      isHidden: { $ne: true },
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
      isHidden: { $ne: true },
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
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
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

  async findMineForEdit(id: string, author: AuthenticatedUser) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Post not found');
    }
    const post = await this.requirePosts()
      .findOne({
        _id: new Types.ObjectId(id),
        authorId: author.id,
        deletedAt: null,
      })
      .exec();
    if (!post) throw new NotFoundException('Post not found');
    return this.toResponse(post);
  }

  async findPublishedByTag(tag: string, query: ListMyPostsQueryDto) {
    const normalizedTag = tag.trim();
    if (!normalizedTag || normalizedTag.length > 30) {
      throw new BadRequestException('tag must contain 1 to 30 characters');
    }
    const posts = this.requirePosts();
    const page = query.page ?? 1;
    const limit = query.limit ?? DEFAULT_PAGE_SIZE;
    const filter = {
      status: BlogPostStatus.Published,
      deletedAt: null,
      isHidden: { $ne: true },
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
    let attachedItinerary: ItineraryDocument | undefined;
    if (input.itineraryId !== undefined) {
      attachedItinerary = await this.validateOwnedItinerary(
        input.itineraryId,
        author,
      );
      updates.itineraryId = String(attachedItinerary._id);
    }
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
    return this.toResponse(
      post,
      undefined,
      attachedItinerary
        ? this.toItinerarySummary(attachedItinerary)
        : undefined,
    );
  }

  async attachItinerary(
    postId: string,
    author: AuthenticatedUser,
    input: AttachBlogItineraryDto,
  ): Promise<BlogPostResponseDto> {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundException('Post not found');
    }
    const posts = this.requirePosts();
    const id = new Types.ObjectId(postId);
    const existingPost = await posts
      .findOne({ _id: id, authorId: author.id, deletedAt: null })
      .exec();
    if (!existingPost) {
      throw new NotFoundException('Post not found');
    }

    const itinerary = await this.validateOwnedItinerary(
      input?.itineraryId,
      author,
    );

    const updated = await posts
      .findOneAndUpdate(
        { _id: id, authorId: author.id, deletedAt: null },
        { $set: { itineraryId: String(itinerary._id) } },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
    if (!updated) {
      throw new NotFoundException('Post not found');
    }

    return this.toResponse(
      updated,
      undefined,
      this.toItinerarySummary(itinerary),
    );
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

  async attachImages(
    postId: string,
    author: AuthenticatedUser,
    files: UploadedMediaFile[] = [],
  ): Promise<BlogPostResponseDto> {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundException('Post not found');
    }
    const posts = this.requirePosts();
    const id = new Types.ObjectId(postId);
    const post = await posts
      .findOne({ _id: id, authorId: author.id, deletedAt: null })
      .exec();
    if (!post) throw new NotFoundException('Post not found');

    if (!files?.length) {
      throw new BadRequestException('At least one image file is required');
    }
    const existingCount = post.images?.length ?? 0;
    if (existingCount + files.length > MAX_IMAGES_PER_ENTITY) {
      throw new BadRequestException(
        `A blog post can have at most ${MAX_IMAGES_PER_ENTITY} images`,
      );
    }

    const uploaded = await this.media.upload(
      MediaEntityType.BlogPost,
      String(post._id),
      author.id,
      files,
    );
    const newImages = uploaded.images.map(({ id: assetId, url }) => ({
      assetId,
      url,
    }));

    let updated: BlogPostDocument | null = null;
    try {
      updated = await posts
        .findOneAndUpdate(
          {
            _id: id,
            authorId: author.id,
            deletedAt: null,
            [`images.${MAX_IMAGES_PER_ENTITY - files.length}`]: {
              $exists: false,
            },
          },
          { $push: { images: { $each: newImages } } },
          { returnDocument: 'after', runValidators: true },
        )
        .exec();
    } catch (error) {
      await Promise.all(
        uploaded.images.map((image) =>
          this.media
            .removeForEntity(
              image.id,
              MediaEntityType.BlogPost,
              String(post._id),
            )
            .catch(() => undefined),
        ),
      );
      throw error;
    }

    if (!updated) {
      await Promise.all(
        uploaded.images.map((image) =>
          this.media
            .removeForEntity(
              image.id,
              MediaEntityType.BlogPost,
              String(post._id),
            )
            .catch(() => undefined),
        ),
      );
      throw new BadRequestException(
        `A blog post can have at most ${MAX_IMAGES_PER_ENTITY} images`,
      );
    }
    return this.toResponse(updated);
  }

  async removeImage(
    postId: string,
    imageId: string,
    author: AuthenticatedUser,
  ): Promise<BlogPostResponseDto> {
    if (!Types.ObjectId.isValid(postId)) {
      throw new NotFoundException('Post not found');
    }
    const normalizedImageId = imageId.trim();
    if (!normalizedImageId) {
      throw new NotFoundException('Image not found');
    }

    const posts = this.requirePosts();
    const id = new Types.ObjectId(postId);
    const post = await posts
      .findOne({ _id: id, authorId: author.id, deletedAt: null })
      .exec();
    if (!post) throw new NotFoundException('Post not found');

    const hasImage = (post.images ?? []).some(
      (image) => image.assetId === normalizedImageId,
    );
    if (!hasImage) {
      throw new NotFoundException('Image not found');
    }

    await this.media.removeForEntity(
      normalizedImageId,
      MediaEntityType.BlogPost,
      String(post._id),
    );
    const updated = await posts
      .findOneAndUpdate(
        { _id: id, authorId: author.id, deletedAt: null },
        { $pull: { images: { assetId: normalizedImageId } } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) throw new NotFoundException('Post not found');
    return this.toResponse(updated);
  }

  /**
   * Retrieves a public author profile containing display name, join date,
   * paginated published blog posts, and paginated Public itineraries (BLG-12).
   * Excludes drafts, deleted/hidden posts, private/hidden itineraries, and private account fields.
   */
  async getAuthorProfile(
    authorId: string,
    query: AuthorProfileQueryDto = {},
  ): Promise<AuthorProfileResponseDto> {
    if (!Types.ObjectId.isValid(authorId)) {
      throw new NotFoundException('Author not found');
    }

    const users = this.requireUsers();
    const posts = this.requirePosts();
    const itineraries = this.requireItineraries();

    const objectId = new Types.ObjectId(authorId);
    const author = await this.findPublicAuthorById(users, objectId);
    if (!author || author.status === AccountStatus.Deactivated) {
      throw new NotFoundException('Author not found');
    }

    const normalizedAuthorId = String(author._id);
    const postsPage = Math.max(1, query.postsPage ?? query.page ?? 1);
    const postsLimit = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, query.postsLimit ?? query.limit ?? DEFAULT_PAGE_SIZE),
    );
    const itinerariesPage = Math.max(
      1,
      query.itinerariesPage ?? query.page ?? 1,
    );
    const itinerariesLimit = Math.min(
      MAX_PAGE_SIZE,
      Math.max(1, query.itinerariesLimit ?? query.limit ?? DEFAULT_PAGE_SIZE),
    );

    const postFilter = {
      authorId: normalizedAuthorId,
      status: BlogPostStatus.Published,
      deletedAt: null,
      isHidden: { $ne: true },
    };

    const itineraryFilter = {
      ownerId: objectId,
      visibility: 'Public' as const,
      isHidden: { $ne: true },
    };

    const [postRecords, postsTotal, itineraryRecords, itinerariesTotal] =
      await Promise.all([
        posts
          .find(postFilter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((postsPage - 1) * postsLimit)
          .limit(postsLimit)
          .exec(),
        posts.countDocuments(postFilter).exec(),
        itineraries
          .find(itineraryFilter)
          .sort({ updatedAt: -1, _id: -1 })
          .skip((itinerariesPage - 1) * itinerariesLimit)
          .limit(itinerariesLimit)
          .exec(),
        itineraries.countDocuments(itineraryFilter).exec(),
      ]);

    const attachedItineraryMap =
      await this.resolvePublicItineraries(postRecords);
    const postsPagination = paginationMetadata(
      postsPage,
      postsLimit,
      postsTotal,
    );
    const itinerariesPagination = paginationMetadata(
      itinerariesPage,
      itinerariesLimit,
      itinerariesTotal,
    );

    return {
      author: {
        id: normalizedAuthorId,
        name: author.name,
        joinedAt: author.createdAt,
      },
      posts: {
        items: postRecords.map((post) =>
          this.toResponse(
            post,
            author.name,
            post.itineraryId
              ? (attachedItineraryMap.get(post.itineraryId) ?? null)
              : undefined,
          ),
        ),
        pagination: postsPagination,
        ...postsPagination,
      },
      itineraries: {
        items: itineraryRecords.map((itinerary) =>
          this.toPublicAuthorItinerarySummary(itinerary),
        ),
        pagination: itinerariesPagination,
        ...itinerariesPagination,
      },
    };
  }

  private requireUsers(): Model<User> {
    if (!this.users)
      throw new ServiceUnavailableException('The database is not configured');
    return this.users;
  }

  private async findPublicAuthorById(
    users: Model<User>,
    authorId: Types.ObjectId,
  ): Promise<{
    _id: Types.ObjectId | string;
    name: string;
    createdAt: Date;
    status?: AccountStatus;
  } | null> {
    const query = users.findOne({
      _id: authorId,
      status: { $ne: AccountStatus.Deactivated },
    }) as unknown as {
      select?: (fields: string) => unknown;
      lean?: () => unknown;
      exec?: () => Promise<{
        _id: Types.ObjectId | string;
        name: string;
        createdAt: Date;
        status?: AccountStatus;
      } | null>;
    };
    const selected =
      typeof query?.select === 'function'
        ? query.select('_id name createdAt status')
        : query;
    const leaned =
      typeof (selected as { lean?: () => unknown })?.lean === 'function'
        ? (selected as { lean: () => unknown }).lean()
        : selected;
    if (
      typeof (leaned as { exec?: () => Promise<unknown> })?.exec === 'function'
    ) {
      return await (
        leaned as {
          exec: () => Promise<{
            _id: Types.ObjectId | string;
            name: string;
            createdAt: Date;
            status?: AccountStatus;
          } | null>;
        }
      ).exec();
    }
    return (
      (await (leaned as Promise<{
        _id: Types.ObjectId | string;
        name: string;
        createdAt: Date;
        status?: AccountStatus;
      } | null>)) ?? null
    );
  }

  private toPublicAuthorItinerarySummary(
    itinerary: {
      _id: Types.ObjectId | string;
      title: string;
      countries?: string[];
      startDate: Date;
      days?: unknown[];
      numberOfDays?: number;
      createdAt?: Date;
      updatedAt?: Date;
    },
  ): PublicAuthorItinerarySummaryDto {
    const numberOfDays = Array.isArray(itinerary.days)
      ? itinerary.days.length
      : (itinerary.numberOfDays ?? 0);
    return {
      id: String(itinerary._id),
      title: itinerary.title,
      countries: itinerary.countries ?? [],
      startDate: itinerary.startDate,
      numberOfDays,
      visibility: 'Public',
      ...(itinerary.createdAt ? { createdAt: itinerary.createdAt } : {}),
      ...(itinerary.updatedAt ? { updatedAt: itinerary.updatedAt } : {}),
    };
  }

  private requirePosts(): Model<BlogPost> {
    if (!this.posts)
      throw new ServiceUnavailableException('The database is not configured');
    return this.posts;
  }

  private requireItineraries(): Model<ItineraryDocument> {
    if (!this.itineraries)
      throw new ServiceUnavailableException('The database is not configured');
    return this.itineraries;
  }

  private async validateOwnedItinerary(
    itineraryId: string | undefined,
    author: AuthenticatedUser,
  ): Promise<ItineraryDocument> {
    const normalizedId =
      typeof itineraryId === 'string' ? itineraryId.trim() : '';
    if (!normalizedId || !Types.ObjectId.isValid(normalizedId)) {
      throw new BadRequestException(
        'itineraryId must be a valid itinerary ID',
      );
    }
    const itineraries = this.requireItineraries();
    const itinerary = await this.findItineraryById(itineraries, normalizedId);
    if (!itinerary || String(itinerary.ownerId) !== author.id) {
      throw new NotFoundException('Itinerary not found');
    }
    return itinerary;
  }

  private async findItineraryById(
    itineraries: Model<ItineraryDocument>,
    itineraryId: string,
  ): Promise<ItineraryDocument | null> {
    const objectId = new Types.ObjectId(itineraryId);
    const modelWithFindOne = itineraries as unknown as {
      findOne?: (filter: Record<string, unknown>) => unknown;
      findById?: (id: Types.ObjectId) => unknown;
    };
    const query =
      typeof modelWithFindOne.findOne === 'function'
        ? modelWithFindOne.findOne({ _id: objectId })
        : typeof modelWithFindOne.findById === 'function'
          ? modelWithFindOne.findById(objectId)
          : undefined;
    if (!query) return null;
    if (
      typeof (query as { exec?: () => Promise<ItineraryDocument | null> })
        ?.exec === 'function'
    ) {
      return await (
        query as { exec: () => Promise<ItineraryDocument | null> }
      ).exec();
    }
    return (await (query as Promise<ItineraryDocument | null>)) ?? null;
  }

  private async resolvePublicItinerary(
    itineraryId: string | null | undefined,
  ): Promise<BlogPostItinerarySummaryDto | null> {
    if (
      !itineraryId ||
      !this.itineraries ||
      !Types.ObjectId.isValid(itineraryId)
    ) {
      return null;
    }
    const itinerary = await this.findItineraryById(
      this.itineraries,
      itineraryId,
    );
    if (
      !itinerary ||
      itinerary.visibility !== 'Public' ||
      itinerary.isHidden === true
    ) {
      return null;
    }
    return this.toItinerarySummary(itinerary);
  }

  private async resolvePublicItineraries(
    records: BlogPostDocument[],
  ): Promise<Map<string, BlogPostItinerarySummaryDto>> {
    const map = new Map<string, BlogPostItinerarySummaryDto>();
    if (!this.itineraries || records.length === 0) return map;
    const validIds = [
      ...new Set(
        records
          .map((post) => post.itineraryId)
          .filter(
            (id): id is string => Boolean(id) && Types.ObjectId.isValid(id!),
          ),
      ),
    ];
    if (validIds.length === 0) return map;
    await Promise.all(
      validIds.map(async (id) => {
        const resolved = await this.resolvePublicItinerary(id);
        if (resolved) {
          map.set(id, resolved);
        }
      }),
    );
    return map;
  }

  private toItinerarySummary(
    itinerary: ItineraryDocument,
  ): BlogPostItinerarySummaryDto {
    const numberOfDays = Array.isArray(itinerary.days)
      ? itinerary.days.length
      : (itinerary.numberOfDays ?? 0);
    return {
      id: String(itinerary._id),
      title: itinerary.title,
      countries: itinerary.countries ?? [],
      startDate: itinerary.startDate,
      numberOfDays,
      visibility: itinerary.visibility ?? 'Private',
    };
  }

  private toResponse(
    post: BlogPostDocument,
    resolvedAuthorName?: string,
    resolvedItinerary?: BlogPostItinerarySummaryDto | null,
  ): BlogPostResponseDto {
    const likeCount = post.likeCount ?? 0;
    const commentCount = post.commentCount ?? 0;
    const authorName =
      resolvedAuthorName ??
      (post as unknown as { authorName?: string }).authorName;
    const hasItineraryReference =
      post.itineraryId !== undefined || resolvedItinerary !== undefined;
    const exposedItineraryId =
      resolvedItinerary !== undefined
        ? (resolvedItinerary?.id ?? null)
        : (post.itineraryId ?? null);
    return {
      id: String(post._id),
      title: post.title,
      body: post.body,
      excerpt: buildExcerpt(post.body),
      tags: post.tags,
      status: post.status,
      authorId: post.authorId,
      ...(authorName !== undefined ? { authorName } : {}),
      ...(hasItineraryReference ? { itineraryId: exposedItineraryId } : {}),
      ...(resolvedItinerary !== undefined
        ? { itinerary: resolvedItinerary }
        : {}),
      images: post.images,
      createdAt: post.createdAt as Date,
      updatedAt: post.updatedAt as Date,
      likeCount,
      commentCount,
      interactionScore: likeCount + commentCount,
    };
  }

  private async findMatchingPosts(
    posts: Model<BlogPost>,
    filter: Record<string, unknown>,
  ): Promise<BlogPostDocument[]> {
    const query = posts.find(filter) as unknown as {
      sort?: (spec: Record<string, 1 | -1>) => unknown;
      exec?: () => Promise<BlogPostDocument[]>;
    };
    const sorted =
      typeof query?.sort === 'function'
        ? query.sort({ createdAt: -1, _id: -1 })
        : query;
    if (
      typeof (sorted as { exec?: () => Promise<BlogPostDocument[]> })?.exec ===
      'function'
    ) {
      return await (
        sorted as { exec: () => Promise<BlogPostDocument[]> }
      ).exec();
    }
    if (typeof query?.exec === 'function') {
      return await query.exec();
    }
    return (await (sorted as Promise<BlogPostDocument[]>)) ?? [];
  }

  private async findUsers(
    filter: Record<string, unknown>,
    fields = '_id name',
  ): Promise<Array<{ _id: Types.ObjectId | string; name: string; status?: AccountStatus }>> {
    if (!this.users) return [];
    const query = this.users.find(filter) as unknown as {
      select?: (fields: string) => unknown;
      lean?: () => unknown;
      exec?: () => Promise<
        Array<{ _id: Types.ObjectId | string; name: string; status?: AccountStatus }>
      >;
    };
    const selected =
      typeof query?.select === 'function' ? query.select(fields) : query;
    const leaned =
      typeof (selected as { lean?: () => unknown })?.lean === 'function'
        ? (selected as { lean: () => unknown }).lean()
        : selected;
    if (
      typeof (leaned as { exec?: () => Promise<unknown> })?.exec === 'function'
    ) {
      return (
        (await (
          leaned as {
            exec: () => Promise<
              Array<{ _id: Types.ObjectId | string; name: string; status?: AccountStatus }>
            >;
          }
        ).exec()) ?? []
      );
    }
    return (
      (await (leaned as Promise<
        Array<{ _id: Types.ObjectId | string; name: string; status?: AccountStatus }>
      >)) ?? []
    );
  }

  private async resolveAuthorNames(
    records: BlogPostDocument[],
    preloaded: Array<{ _id: Types.ObjectId | string; name: string }> = [],
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    for (const user of preloaded) {
      map.set(String(user._id), user.name);
    }
    if (!this.users || records.length === 0) return map;
    const missingIds = [
      ...new Set(
        records
          .map((post) => post.authorId)
          .filter((authorId) => Boolean(authorId) && !map.has(authorId)),
      ),
    ];
    if (missingIds.length === 0) return map;
    const loaded = await this.findUsers({ _id: { $in: missingIds } });
    for (const user of loaded) {
      map.set(String(user._id), user.name);
    }
    return map;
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

const EXCERPT_MAX_LENGTH = 160;

function buildExcerpt(body: string): string {
  const normalized = (body ?? '').trim().replace(/\s+/g, ' ');
  if (normalized.length <= EXCERPT_MAX_LENGTH) {
    return normalized;
  }
  return `${normalized.slice(0, EXCERPT_MAX_LENGTH).trimEnd()}...`;
}

function comparePostsByInteractionAndRecency(
  a: BlogPostDocument,
  b: BlogPostDocument,
): number {
  const scoreA = (a.likeCount ?? 0) + (a.commentCount ?? 0);
  const scoreB = (b.likeCount ?? 0) + (b.commentCount ?? 0);
  if (scoreB !== scoreA) {
    return scoreB - scoreA;
  }
  const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
  const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (timeB !== timeA) {
    return timeB - timeA;
  }
  return String(b._id ?? '').localeCompare(String(a._id ?? ''));
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 11000
  );
}
