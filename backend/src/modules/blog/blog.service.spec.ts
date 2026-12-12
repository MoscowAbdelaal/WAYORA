import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Model, Types } from 'mongoose';
import { AuthenticatedUser } from '../auth/auth-session.service';
import { AccountStatus, UserRole } from '../auth/schemas/user.schema';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { RoleGuard } from '../authorization/role.guard';
import { REQUIRED_ROLES_METADATA } from '../authorization/roles.decorator';
import { MediaEntityType } from '../media/media.constants';
import { MediaUploadService } from '../media/media-upload.service';
import { CreateBlogPostDto } from './dto/create-blog-post.dto';
import { ListPublishedPostsQueryDto } from './dto/list-published-posts-query.dto';
import { BlogCommentsController, BlogController } from './blog.controller';
import { BlogPost, BlogPostStatus } from './schemas/blog-post.schema';
import { BlogComment } from './schemas/blog-comment.schema';
import { User } from '../auth/schemas/user.schema';
import { BlogService } from './blog.service';
import { UpdateBlogPostDto } from './dto/update-blog-post.dto';
import { CreateBlogCommentDto } from './dto/create-blog-comment.dto';
import { UpdateBlogCommentDto } from './dto/update-blog-comment.dto';
import { BlogLike, BlogLikeSchema } from './schemas/blog-like.schema';
import { AttachBlogItineraryDto } from './dto/attach-blog-itinerary.dto';
import { ItineraryDocument } from '../../itineraries/schemas/itinerary.schema';

describe('BlogService (BLG-01)', () => {
  const author: AuthenticatedUser = {
    id: 'author-1',
    name: 'Writer',
    email: 'writer@example.com',
    role: UserRole.RegisteredUser,
    mustChangePassword: false,
  };
  let posts: Record<string, jest.Mock>;
  let comments: Record<string, jest.Mock>;
  let likes: Record<string, jest.Mock>;
  let users: Record<string, jest.Mock>;
  let itineraries: Record<string, jest.Mock>;
  let media: { upload: jest.Mock; removeForEntity: jest.Mock };
  let service: BlogService;

  beforeEach(() => {
    posts = {
      create: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
      countDocuments: jest.fn(),
      findOneAndUpdate: jest.fn(),
      updateOne: jest.fn(),
    };
    comments = {
      create: jest.fn(),
      find: jest.fn(),
      findOne: jest.fn(),
      deleteOne: jest.fn(),
      findOneAndUpdate: jest.fn(),
      findOneAndDelete: jest.fn(),
    };
    comments.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
    });
    comments.deleteOne.mockReturnValue({ exec: jest.fn().mockResolvedValue({}) });
    likes = { updateOne: jest.fn(), deleteOne: jest.fn() };
    users = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
        }),
      }),
      find: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue([]),
          }),
        }),
      }),
    };
    media = {
      upload: jest.fn(),
      removeForEntity: jest.fn().mockResolvedValue({ message: 'removed' }),
    };
    itineraries = {
      findOne: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(null),
      }),
    };
    service = new BlogService(
      media as unknown as MediaUploadService,
      posts as unknown as Model<BlogPost>,
      comments as unknown as Model<BlogComment>,
      likes as unknown as Model<BlogLike>,
      users as unknown as Model<User>,
      itineraries as unknown as Model<ItineraryDocument>,
    );
  });

  function storedPost(input: Record<string, unknown>) {
    return {
      _id: new Types.ObjectId(),
      createdAt: new Date('2026-11-09T12:00:00Z'),
      updatedAt: new Date('2026-11-09T12:00:00Z'),
      tags: [],
      images: [],
      likeCount: 0,
      commentCount: 0,
      deletedAt: null,
      ...input,
    };
  }

  it('creates a draft by default and persists the authenticated author', async () => {
    posts.create.mockImplementation(async (input) => storedPost(input));
    const result = await service.create(author, {
      title: 'A trip',
      body: 'Travel notes',
    });
    expect(posts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'A trip',
        body: 'Travel notes',
        status: BlogPostStatus.Draft,
        authorId: author.id,
      }),
    );
    expect(result).toMatchObject({
      title: 'A trip',
      status: 'Draft',
      authorId: author.id,
    });
  });

  it('creates a published post and includes optional tags and GEN-08 images', async () => {
    posts.create.mockImplementation(async (input) => storedPost(input));
    media.upload.mockResolvedValue({
      images: [{ id: 'asset-1', url: '/media/photo.png' }],
    });
    const result = await service.create(
      author,
      {
        title: 'Cairo',
        body: 'A story',
        tags: ['cairo'],
        status: BlogPostStatus.Published,
      },
      [{ buffer: Buffer.from('image'), mimetype: 'image/png', size: 5 }],
    );
    expect(media.upload).toHaveBeenCalledWith(
      MediaEntityType.BlogPost,
      expect.any(String),
      author.id,
      expect.any(Array),
    );
    expect(posts.create).toHaveBeenCalledWith(
      expect.objectContaining({
        status: BlogPostStatus.Published,
        tags: ['cairo'],
        images: [{ assetId: 'asset-1', url: '/media/photo.png' }],
      }),
    );
    expect(result.status).toBe('Published');
  });

  it('removes uploaded images if post persistence fails', async () => {
    media.upload.mockResolvedValue({
      images: [{ id: 'asset-1', url: '/media/photo.png' }],
    });
    posts.create.mockRejectedValue(new Error('database failure'));
    await expect(
      service.create(author, { title: 'Cairo', body: 'A story' }, [
        { buffer: Buffer.from('image'), mimetype: 'image/png', size: 5 },
      ]),
    ).rejects.toThrow('database failure');
    expect(media.removeForEntity).toHaveBeenCalledWith(
      'asset-1',
      MediaEntityType.BlogPost,
      expect.any(String),
    );
  });

  it('returns a paginated published-only list with exact case-insensitive tag filtering', async () => {
    const published = storedPost({
      title: 'Public',
      body: 'Story',
      status: BlogPostStatus.Published,
      authorId: author.id,
    });
    const exec = jest.fn().mockResolvedValue([published]);
    const limit = jest.fn().mockReturnValue({ exec });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    posts.find.mockReturnValue({ sort });
    posts.countDocuments.mockReturnValue({
      exec: jest.fn().mockResolvedValue(1),
    });

    await expect(
      service.findPublished({ page: 2, limit: 10, tag: 'Cairo' }),
    ).resolves.toMatchObject({
      items: [expect.objectContaining({ title: 'Public' })],
      total: 1,
      page: 2,
      limit: 10,
      totalPages: 1,
    });
    expect(posts.find).toHaveBeenCalledWith({
      status: BlogPostStatus.Published,
      deletedAt: null,
      isHidden: { $ne: true },
      tags: /^Cairo$/i,
    });
    expect(sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
    expect(skip).toHaveBeenCalledWith(10);
  });

  it('returns an empty paginated result when no published posts match', async () => {
    const exec = jest.fn().mockResolvedValue([]);
    const limit = jest.fn().mockReturnValue({ exec });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    posts.find.mockReturnValue({ sort });
    posts.countDocuments.mockReturnValue({
      exec: jest.fn().mockResolvedValue(0),
    });

    await expect(
      service.findPublished({ page: 1, limit: 20 }),
    ).resolves.toEqual({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
  });

  it('excludes posts by deactivated authors from the public feed', async () => {
    const deactivatedId = new Types.ObjectId();
    users.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([{ _id: deactivatedId, status: AccountStatus.Deactivated }]) }),
      }),
    });
    const exec = jest.fn().mockResolvedValue([]);
    posts.find.mockReturnValue({ sort: jest.fn().mockReturnValue({ skip: jest.fn().mockReturnValue({ limit: jest.fn().mockReturnValue({ exec }) }) }) });
    posts.countDocuments.mockReturnValue({ exec: jest.fn().mockResolvedValue(0) });

    await service.findPublished({ page: 1, limit: 10 });

    expect(posts.find).toHaveBeenCalledWith(expect.objectContaining({ authorId: { $nin: [deactivatedId.toString()] } }));
    expect(posts.countDocuments).toHaveBeenCalledWith(expect.objectContaining({ authorId: { $nin: [deactivatedId.toString()] } }));
  });

  it('keeps published posts from suspended authors visible', async () => {
    const authorId = new Types.ObjectId();
    const post = storedPost({
      authorId: authorId.toString(),
      title: 'Still public after suspension',
      body: 'Suspension does not hide existing content.',
      status: BlogPostStatus.Published,
    });
    posts.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        skip: jest.fn().mockReturnValue({
          limit: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([post]) }),
        }),
      }),
    });
    posts.countDocuments.mockReturnValue({ exec: jest.fn().mockResolvedValue(1) });
    users.find.mockImplementation((filter: Record<string, unknown>) => ({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue(
            'status' in filter
              ? []
              : [{ _id: authorId, name: 'Suspended author', status: AccountStatus.Suspended }],
          ),
        }),
      }),
    }));

    const result = await service.findPublished({ page: 1, limit: 10 });

    expect(users.find).toHaveBeenCalledWith({ status: AccountStatus.Deactivated });
    expect(posts.find).toHaveBeenCalledWith(expect.objectContaining({
      status: BlogPostStatus.Published,
      isHidden: { $ne: true },
    }));
    expect(result.items).toEqual([expect.objectContaining({
      title: 'Still public after suspension',
      authorName: 'Suspended author',
    })]);
  });

  it('searches published posts by keyword across title, tags, and author name and ranks by interaction score then recency (BLG-09)', async () => {
    users.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue([
            { _id: 'author-1', name: 'Nadia Cairo' },
            { _id: 'author-2', name: 'Omar Traveler' },
          ]),
        }),
      }),
    });

    const longBody = `${'Exploring historic streets and local markets in the city. '.repeat(4)}Final note.`;
    const olderTiePost = storedPost({
      _id: new Types.ObjectId('650000000000000000000001'),
      title: 'Cairo Museums Guide',
      body: 'Short body',
      tags: ['history'],
      status: BlogPostStatus.Published,
      authorId: 'author-2',
      likeCount: 2,
      commentCount: 3, // score = 5
      createdAt: new Date('2026-11-10T10:00:00Z'),
    });
    const newerTiePost = storedPost({
      _id: new Types.ObjectId('650000000000000000000002'),
      title: 'Hidden Gems',
      body: longBody,
      tags: ['cairo'],
      status: BlogPostStatus.Published,
      authorId: 'author-2',
      likeCount: 4,
      commentCount: 1, // score = 5, newer than olderTiePost
      createdAt: new Date('2026-11-12T10:00:00Z'),
    });
    const topScoredAuthorMatchPost = storedPost({
      _id: new Types.ObjectId('650000000000000000000003'),
      title: 'Red Sea Diving',
      body: 'Coral reefs and clear waters',
      tags: ['diving'],
      status: BlogPostStatus.Published,
      authorId: 'author-1', // matched by author name "Nadia Cairo"
      likeCount: 6,
      commentCount: 4, // score = 10
      createdAt: new Date('2026-11-08T10:00:00Z'),
    });
    const draftPost = storedPost({
      _id: new Types.ObjectId('650000000000000000000004'),
      title: 'Cairo Draft Secret',
      body: 'Unpublished draft',
      tags: ['cairo'],
      status: BlogPostStatus.Draft,
      authorId: 'author-1',
      likeCount: 99,
      commentCount: 99,
    });

    posts.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue([
          olderTiePost,
          draftPost,
          newerTiePost,
          topScoredAuthorMatchPost,
        ]),
      }),
    });

    const result = await service.findPublished({
      page: 1,
      limit: 20,
      search: 'Cairo',
    });

    expect(posts.find).toHaveBeenCalledWith({
      status: BlogPostStatus.Published,
      deletedAt: null,
      isHidden: { $ne: true },
      $or: [
        { title: /Cairo/i },
        { tags: /Cairo/i },
        { authorId: { $in: ['author-1', 'author-2'] } },
      ],
    });
    expect(result.total).toBe(3);
    expect(result.totalPages).toBe(1);
    expect(result.items.map((item) => item.title)).toEqual([
      'Red Sea Diving',
      'Hidden Gems',
      'Cairo Museums Guide',
    ]);
    expect(result.items[0]).toMatchObject({
      title: 'Red Sea Diving',
      authorId: 'author-1',
      authorName: 'Nadia Cairo',
      excerpt: 'Coral reefs and clear waters',
      interactionScore: 10,
      createdAt: topScoredAuthorMatchPost.createdAt,
    });
    expect(result.items[1].excerpt).toHaveLength(163);
    expect(result.items[1].excerpt?.endsWith('...')).toBe(true);
    expect(result.items[1].interactionScore).toBe(5);
    expect(result.items[2].interactionScore).toBe(5);
  });

  it('returns a valid empty search result when no published posts match a keyword (BLG-09)', async () => {
    posts.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
      }),
    });

    await expect(
      service.searchPublished({ page: 1, limit: 20, q: 'nonexistent-keyword' }),
    ).resolves.toEqual({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
  });

  it('rejects blank or oversized search keywords in searchPublished (BLG-09)', async () => {
    await expect(
      service.searchPublished({ page: 1, limit: 20, search: '   ' }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.searchPublished({ page: 1, limit: 20, q: 'a'.repeat(101) }),
    ).rejects.toThrow(BadRequestException);
  });

  it('returns published post details, including author identity and comments', async () => {
    const id = new Types.ObjectId();
    const published = storedPost({
      _id: id,
      title: 'Public',
      body: 'Story',
      tags: ['cairo'],
      status: BlogPostStatus.Published,
      authorId: author.id,
      likeCount: 4,
      commentCount: 0,
    });
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(published),
    });

    await expect(
      service.findPublishedById(id.toString()),
    ).resolves.toMatchObject({
      title: 'Public',
      authorId: author.id,
      createdAt: published.createdAt,
      body: 'Story',
      tags: ['cairo'],
      images: [],
      likeCount: 4,
      comments: [],
    });
    expect(posts.findOne).toHaveBeenCalledWith({
      _id: id,
      status: BlogPostStatus.Published,
      deletedAt: null,
      isHidden: { $ne: true },
    });
  });

  it('does not expose a draft or invalid post ID through the detail endpoint', async () => {
    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(
      service.findPublishedById(new Types.ObjectId().toString()),
    ).rejects.toThrow(NotFoundException);
    await expect(service.findPublishedById('not-an-id')).rejects.toThrow(
      NotFoundException,
    );
  });

  it('hides a published post when its author is deactivated', async () => {
    const id = new Types.ObjectId();
    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(storedPost({ _id: id, authorId: new Types.ObjectId().toString(), status: BlogPostStatus.Published })) });
    users.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({ status: AccountStatus.Deactivated }) }) }) });

    await expect(service.findPublishedById(id.toString())).rejects.toThrow(NotFoundException);
  });

  it('creates a comment for a published post and increments its count', async () => {
    const id = new Types.ObjectId();
    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue({ _id: id }) });
    posts.updateOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    });
    comments.create.mockImplementation(async (input) => ({
      _id: new Types.ObjectId(),
      createdAt: new Date('2026-11-13T12:00:00Z'),
      ...input,
    }));

    const result = await service.createComment(id.toString(), author, {
      content: '  Great post!  ',
    } as CreateBlogCommentDto);

    expect(comments.create).toHaveBeenCalledWith({
      postId: id.toString(), authorId: author.id, content: '  Great post!  ',
    });
    expect(posts.updateOne).toHaveBeenCalledWith(
      { _id: id, status: BlogPostStatus.Published, deletedAt: null, isHidden: { $ne: true } },
      { $inc: { commentCount: 1 } },
    );
    expect(result).toMatchObject({
      postId: id.toString(), authorId: author.id, content: '  Great post!  ',
    });
  });

  it('rejects comments on drafts and missing posts, including invalid IDs', async () => {
    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    const id = new Types.ObjectId().toString();
    await expect(service.createComment(id, author, { content: 'Hi' })).rejects.toThrow(NotFoundException);
    await expect(service.createComment('bad-id', author, { content: 'Hi' })).rejects.toThrow(NotFoundException);
    expect(comments.create).not.toHaveBeenCalled();
  });

  it('does not list comments for a hidden post', async () => {
    const id = new Types.ObjectId();
    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });

    await expect(service.findComments(id.toString())).rejects.toThrow(NotFoundException);
    expect(posts.findOne).toHaveBeenCalledWith({
      _id: id,
      status: BlogPostStatus.Published,
      deletedAt: null,
      isHidden: { $ne: true },
    });
    expect(comments.find).not.toHaveBeenCalled();
  });

  it('removes a created comment if the post stops being public before count update', async () => {
    const id = new Types.ObjectId();
    const commentId = new Types.ObjectId();
    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue({ _id: id }) });
    posts.updateOne.mockReturnValue({ exec: jest.fn().mockResolvedValue({ matchedCount: 0 }) });
    comments.create.mockResolvedValue({
      _id: commentId, postId: id.toString(), authorId: author.id,
      content: 'Hello', createdAt: new Date(),
    });
    await expect(service.createComment(id.toString(), author, { content: 'Hello' })).rejects.toThrow(NotFoundException);
    expect(comments.deleteOne).toHaveBeenCalledWith({ _id: commentId });
  });

  it('returns comments chronologically and excludes drafts from public retrieval', async () => {
    const id = new Types.ObjectId();
    const older = { _id: new Types.ObjectId(), postId: id.toString(), authorId: 'a', content: 'first', createdAt: new Date('2026-01-01') };
    const newer = { ...older, _id: new Types.ObjectId(), content: 'second', createdAt: new Date('2026-01-02') };
    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue({ _id: id }) });
    const exec = jest.fn().mockResolvedValue([older, newer]);
    const sort = jest.fn().mockReturnValue({ exec });
    comments.find.mockReturnValue({ sort });
    exec.mockResolvedValueOnce([]);
    await expect(service.findComments(id.toString())).resolves.toEqual([]);
    await expect(service.findComments(id.toString())).resolves.toMatchObject([
      { content: 'first' }, { content: 'second' },
    ]);
    expect(sort).toHaveBeenCalledWith({ createdAt: 1, _id: 1 });
    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.findComments(id.toString())).rejects.toThrow(NotFoundException);
  });

  it('labels comments from deactivated authors as Deleted user', async () => {
    const postId = new Types.ObjectId();
    const authorId = new Types.ObjectId();
    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue({ _id: postId }) });
    comments.find.mockReturnValue({ sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([
      { _id: new Types.ObjectId(), postId: postId.toString(), authorId: authorId.toString(), content: 'A comment', createdAt: new Date() },
    ]) }) });
    users.find.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([{ _id: authorId, name: 'Former member', status: AccountStatus.Deactivated }]) }),
      }),
    });

    await expect(service.findComments(postId.toString())).resolves.toMatchObject([{ authorName: 'Deleted user', content: 'A comment' }]);
  });

  it('edits an owned comment without altering creation order or commentCount', async () => {
    const commentId = new Types.ObjectId();
    const postId = new Types.ObjectId().toString();
    const createdAt = new Date('2026-11-13T10:00:00Z');
    const updatedAt = new Date('2026-11-13T11:00:00Z');
    comments.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: commentId,
        postId,
        authorId: author.id,
        content: 'Updated comment text',
        createdAt,
        updatedAt,
      }),
    });

    const result = await service.updateComment(commentId.toString(), author, {
      content: 'Updated comment text',
    } as UpdateBlogCommentDto);

    expect(comments.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: commentId, authorId: author.id },
      { $set: { content: 'Updated comment text' } },
      { returnDocument: 'after', runValidators: true },
    );
    expect(posts.updateOne).not.toHaveBeenCalled();
    expect(result).toEqual({
      id: commentId.toString(),
      postId,
      authorId: author.id,
      authorName: 'Writer',
      content: 'Updated comment text',
      createdAt,
      updatedAt,
    });
  });

  it('lets a comment author read their hidden comment while denying other owners', async () => {
    const commentId = new Types.ObjectId();
    const postId = new Types.ObjectId().toString();
    comments.findOne.mockImplementation(({ authorId }: { authorId: string }) => ({
      exec: jest.fn().mockResolvedValue(authorId === author.id ? {
        _id: commentId, postId, authorId: author.id, content: 'Hidden by moderation', isHidden: true,
        createdAt: new Date('2026-11-13T10:00:00Z'),
      } : null),
    }));

    await expect(service.findOwnedComment(commentId.toString(), author)).resolves.toMatchObject({
      id: commentId.toString(), postId, authorId: author.id, content: 'Hidden by moderation',
    });
    expect(comments.findOne).toHaveBeenCalledWith({ _id: commentId, authorId: author.id });
    await expect(service.findOwnedComment(commentId.toString(), { ...author, id: 'someone-else' })).rejects.toThrow(NotFoundException);
  });

  it('rejects comment edits for invalid IDs, missing comments, or another user comment', async () => {
    comments.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(
      service.updateComment('invalid-id', author, { content: 'Updated' }),
    ).rejects.toThrow(NotFoundException);
    expect(comments.findOneAndUpdate).not.toHaveBeenCalled();

    await expect(
      service.updateComment(new Types.ObjectId().toString(), author, {
        content: 'Updated',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('deletes an owned comment and atomically decrements the post commentCount', async () => {
    const commentId = new Types.ObjectId();
    const postId = new Types.ObjectId();
    comments.findOneAndDelete.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: commentId,
        postId: postId.toString(),
        authorId: author.id,
        content: 'To delete',
        createdAt: new Date('2026-11-13T10:00:00Z'),
        updatedAt: new Date('2026-11-13T10:00:00Z'),
      }),
    });
    posts.updateOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    });

    await expect(
      service.deleteComment(commentId.toString(), author),
    ).resolves.toBeUndefined();
    expect(comments.findOneAndDelete).toHaveBeenCalledWith({
      _id: commentId,
      authorId: author.id,
    });
    expect(posts.updateOne).toHaveBeenCalledWith(
      { _id: postId, commentCount: { $gt: 0 } },
      { $inc: { commentCount: -1 } },
    );
  });

  it('restores a deleted comment if decrementing the post commentCount fails', async () => {
    const commentId = new Types.ObjectId();
    const postId = new Types.ObjectId();
    const deletedComment = {
      _id: commentId,
      postId: postId.toString(),
      authorId: author.id,
      content: 'Keep consistent',
      createdAt: new Date('2026-11-13T10:00:00Z'),
      updatedAt: new Date('2026-11-13T10:05:00Z'),
    };
    comments.findOneAndDelete.mockReturnValue({
      exec: jest.fn().mockResolvedValue(deletedComment),
    });
    posts.updateOne.mockReturnValue({
      exec: jest.fn().mockRejectedValue(new Error('counter update failed')),
    });
    comments.create.mockResolvedValue(deletedComment);

    await expect(
      service.deleteComment(commentId.toString(), author),
    ).rejects.toThrow('counter update failed');
    expect(comments.create).toHaveBeenCalledWith(deletedComment);
  });

  it('rejects comment deletion for invalid IDs, missing comments, or another user comment without changing commentCount', async () => {
    comments.findOneAndDelete.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(service.deleteComment('invalid-id', author)).rejects.toThrow(
      NotFoundException,
    );
    expect(comments.findOneAndDelete).not.toHaveBeenCalled();

    await expect(
      service.deleteComment(new Types.ObjectId().toString(), author),
    ).rejects.toThrow(NotFoundException);
    expect(posts.updateOne).not.toHaveBeenCalled();
  });

  it('creates one like for an authenticated user and increments the count', async () => {
    const id = new Types.ObjectId();
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(storedPost({ _id: id, status: BlogPostStatus.Published })),
    });
    likes.updateOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ upsertedCount: 1 }),
    });
    posts.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: id, likeCount: 1 }),
    });

    await expect(service.likePost(id.toString(), author)).resolves.toEqual({
      liked: true,
      likeCount: 1,
    });
    expect(likes.updateOne).toHaveBeenCalledWith(
      { postId: id.toString(), userId: author.id },
      { $setOnInsert: { postId: id.toString(), userId: author.id } },
      { upsert: true },
    );
    expect(posts.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: id, status: BlogPostStatus.Published, deletedAt: null, isHidden: { $ne: true } },
      { $inc: { likeCount: 1 } },
      { returnDocument: 'after' },
    );
  });

  it('does not increment the count for a repeated like request', async () => {
    const id = new Types.ObjectId();
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(storedPost({ _id: id, status: BlogPostStatus.Published, likeCount: 3 })),
    });
    likes.updateOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ upsertedCount: 0 }),
    });

    await expect(service.likePost(id.toString(), author)).resolves.toEqual({
      liked: true,
      likeCount: 3,
    });
    expect(posts.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('treats a concurrent unique-index conflict as an already-created like', async () => {
    const id = new Types.ObjectId();
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(
        storedPost({ _id: id, status: BlogPostStatus.Published, likeCount: 5 }),
      ),
    });
    likes.updateOne.mockReturnValue({
      exec: jest.fn().mockRejectedValue(Object.assign(new Error('duplicate'), { code: 11000 })),
    });

    await expect(service.likePost(id.toString(), author)).resolves.toEqual({
      liked: true,
      likeCount: 5,
    });
    expect(posts.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('removes an existing like and decrements the count once', async () => {
    const id = new Types.ObjectId();
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(storedPost({ _id: id, status: BlogPostStatus.Published, likeCount: 2 })),
    });
    likes.deleteOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    });
    posts.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ _id: id, likeCount: 1 }),
    });

    await expect(service.unlikePost(id.toString(), author)).resolves.toEqual({
      liked: false,
      likeCount: 1,
    });
    expect(likes.deleteOne).toHaveBeenCalledWith({
      postId: id.toString(), userId: author.id,
    });
    expect(posts.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: id },
      { $inc: { likeCount: -1 } },
      { returnDocument: 'after' },
    );
  });

  it('keeps the count unchanged when a user removes a like twice', async () => {
    const id = new Types.ObjectId();
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(storedPost({ _id: id, status: BlogPostStatus.Published, likeCount: 2 })),
    });
    likes.deleteOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    });

    await expect(service.unlikePost(id.toString(), author)).resolves.toEqual({
      liked: false,
      likeCount: 2,
    });
    expect(posts.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it.each(['likePost', 'unlikePost'] as const)(
    'rejects %s for invalid and unpublished post IDs',
    async (operation) => {
      posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
      await expect(service[operation]('not-an-id', author)).rejects.toThrow(NotFoundException);
      await expect(
        service[operation](new Types.ObjectId().toString(), author),
      ).rejects.toThrow(NotFoundException);
      expect(likes.updateOne).not.toHaveBeenCalled();
      expect(likes.deleteOne).not.toHaveBeenCalled();
    },
  );

  it('enforces one persisted like per post and user', () => {
    expect(BlogLikeSchema.indexes()).toContainEqual([
      { postId: 1, userId: 1 },
      { unique: true },
    ]);
  });

  it('lists only the authenticated author posts, including drafts, as paginated summaries', async () => {
    const records = [
      storedPost({
        title: 'My draft',
        status: BlogPostStatus.Draft,
        authorId: author.id,
        likeCount: 2,
        commentCount: 3,
      }),
    ];
    const exec = jest.fn().mockResolvedValue(records);
    const lean = jest.fn().mockReturnValue({ exec });
    const limit = jest.fn().mockReturnValue({ lean });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    posts.find.mockReturnValue({ sort });
    posts.countDocuments.mockReturnValue({
      exec: jest.fn().mockResolvedValue(1),
    });

    await expect(
      service.listMine(author, { page: 1, limit: 10 }),
    ).resolves.toMatchObject({
      items: [
        {
          title: 'My draft',
          status: BlogPostStatus.Draft,
          likeCount: 2,
          commentCount: 3,
        },
      ],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
    expect(posts.find).toHaveBeenCalledWith({
      authorId: author.id,
      deletedAt: null,
    });
  });

  it('loads the full content of an owned draft for editing', async () => {
    const id = new Types.ObjectId();
    const draft = storedPost({
      _id: id,
      title: 'My saved draft',
      body: 'Full draft body that must not be lost.',
      tags: ['cairo', 'food'],
      status: BlogPostStatus.Draft,
      authorId: author.id,
      images: [{ assetId: 'image-1', url: '/media/image-1.webp' }],
    });
    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(draft) });

    await expect(service.findMineForEdit(id.toString(), author)).resolves.toMatchObject({
      id: id.toString(),
      title: 'My saved draft',
      body: 'Full draft body that must not be lost.',
      tags: ['cairo', 'food'],
      status: BlogPostStatus.Draft,
      images: [{ assetId: 'image-1', url: '/media/image-1.webp' }],
    });
    expect(posts.findOne).toHaveBeenCalledWith({
      _id: id,
      authorId: author.id,
      deletedAt: null,
    });
  });

  it('does not disclose a missing, invalid, deleted, or another author post for editing', async () => {
    await expect(service.findMineForEdit('invalid-id', author)).rejects.toThrow(NotFoundException);
    expect(posts.findOne).not.toHaveBeenCalled();

    posts.findOne.mockReturnValue({ exec: jest.fn().mockResolvedValue(null) });
    await expect(service.findMineForEdit(new Types.ObjectId().toString(), author)).rejects.toThrow(NotFoundException);
    expect(posts.findOne).toHaveBeenCalledWith(expect.objectContaining({ authorId: author.id, deletedAt: null }));
  });

  it('returns a public author profile with only published posts and public itineraries', async () => {
    const authorId = new Types.ObjectId();
    const post = storedPost({ _id: new Types.ObjectId(), authorId: authorId.toString(), status: BlogPostStatus.Published, title: 'Public story' });
    const itinerary = { _id: new Types.ObjectId(), title: 'Public Cairo trip', countries: ['EG'], startDate: new Date('2026-12-01'), days: [{ cityId: 'cairo' }] };
    const pageQuery = <T,>(items: T[]) => ({
      sort: jest.fn().mockReturnValue({ skip: jest.fn().mockReturnValue({ limit: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(items) }) }) }),
    });
    users.findOne.mockReturnValue({ select: jest.fn().mockReturnValue({ lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue({
      _id: authorId, name: 'Public author', createdAt: new Date('2025-01-01'), status: AccountStatus.Active,
    }) }) }) });
    posts.find.mockReturnValue(pageQuery([post]));
    posts.countDocuments.mockReturnValue({ exec: jest.fn().mockResolvedValue(1) });
    itineraries.find = jest.fn().mockReturnValue(pageQuery([itinerary]));
    itineraries.countDocuments = jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(1) });

    const result = await service.getAuthorProfile(authorId.toString(), { postsPage: 1, postsLimit: 10, itinerariesPage: 1, itinerariesLimit: 10 });

    expect(result.author).toMatchObject({ id: authorId.toString(), name: 'Public author', joinedAt: new Date('2025-01-01') });
    expect(result.posts.items[0]).toMatchObject({ title: 'Public story', status: BlogPostStatus.Published });
    expect(result.itineraries.items[0]).toMatchObject({ title: 'Public Cairo trip', visibility: 'Public', numberOfDays: 1 });
    expect(posts.find).toHaveBeenCalledWith({ authorId: authorId.toString(), status: BlogPostStatus.Published, deletedAt: null, isHidden: { $ne: true } });
    expect(itineraries.find).toHaveBeenCalledWith({ ownerId: authorId, visibility: 'Public', isHidden: { $ne: true } });
  });

  it('returns an empty first page when the author has no posts', async () => {
    const exec = jest.fn().mockResolvedValue([]);
    const lean = jest.fn().mockReturnValue({ exec });
    const limit = jest.fn().mockReturnValue({ lean });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    posts.find.mockReturnValue({ sort });
    posts.countDocuments.mockReturnValue({
      exec: jest.fn().mockResolvedValue(0),
    });

    await expect(
      service.listMine(author, { page: 1, limit: 20 }),
    ).resolves.toEqual({
      items: [],
      total: 0,
      page: 1,
      limit: 20,
      totalPages: 0,
    });
  });

  it('finds only published, non-deleted posts matching an exact case-insensitive tag', async () => {
    const published = storedPost({
      title: 'Cairo',
      status: BlogPostStatus.Published,
      tags: ['cairo'],
    });
    const exec = jest.fn().mockResolvedValue([published]);
    const limit = jest.fn().mockReturnValue({ exec });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });
    posts.find.mockReturnValue({ sort });
    posts.countDocuments.mockReturnValue({
      exec: jest.fn().mockResolvedValue(1),
    });

    await expect(
      service.findPublishedByTag('Cairo', { page: 1, limit: 20 }),
    ).resolves.toMatchObject({
      items: [expect.objectContaining({ title: 'Cairo' })],
      total: 1,
    });
    expect(posts.find).toHaveBeenCalledWith(
      expect.objectContaining({
        status: BlogPostStatus.Published,
        deletedAt: null,
        tags: /^Cairo$/i,
      }),
    );
  });

  it('rejects invalid tags in the public tag query', async () => {
    await expect(
      service.findPublishedByTag(' ', { page: 1, limit: 20 }),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.findPublishedByTag('a'.repeat(31), { page: 1, limit: 20 }),
    ).rejects.toThrow(BadRequestException);
  });

  it('updates only supported fields on the authenticated author post', async () => {
    const post = storedPost({
      title: 'Updated',
      body: 'New body',
      tags: ['cairo'],
      authorId: author.id,
    });
    const exec = jest.fn().mockResolvedValue(post);
    posts.findOneAndUpdate.mockReturnValue({ exec });
    const id = new Types.ObjectId().toString();

    await expect(
      service.update(id, author, { title: 'Updated' }),
    ).resolves.toMatchObject({ title: 'Updated' });
    expect(posts.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(id), authorId: author.id, deletedAt: null },
      { $set: { title: 'Updated' } },
      { returnDocument: 'after', runValidators: true },
    );
  });

  it('rejects empty edits and does not reveal posts not owned by the author', async () => {
    await expect(
      service.update(new Types.ObjectId().toString(), author, {}),
    ).rejects.toThrow(BadRequestException);
    posts.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(
      service.update(new Types.ObjectId().toString(), author, { body: 'Edit' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('soft-deletes owned posts so future associated data remains intact', async () => {
    const exec = jest.fn().mockResolvedValue({ matchedCount: 1 });
    posts.updateOne.mockReturnValue({ exec });
    const id = new Types.ObjectId().toString();

    await expect(service.delete(id, author)).resolves.toBeUndefined();
    expect(posts.updateOne).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(id), authorId: author.id, deletedAt: null },
      { $set: { deletedAt: expect.any(Date) } },
    );
  });

  it('does not allow deleting another author post', async () => {
    posts.updateOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({ matchedCount: 0 }),
    });
    await expect(
      service.delete(new Types.ObjectId().toString(), author),
    ).rejects.toThrow(NotFoundException);
  });

  it('restricts post creation to authenticated registered users', () => {
    const guards = Reflect.getMetadata(
      GUARDS_METADATA,
      BlogController.prototype.create,
    ) as Function[];
    const roles = Reflect.getMetadata(
      REQUIRED_ROLES_METADATA,
      BlogController.prototype.create,
    );
    expect(guards).toEqual(
      expect.arrayContaining([AccessTokenGuard, RoleGuard]),
    );
    expect(roles).toEqual([UserRole.RegisteredUser]);

    const roleGuard = new RoleGuard(new Reflector());
    const makeContext = (role: UserRole) =>
      ({
        getHandler: () => BlogController.prototype.create,
        getClass: () => BlogController,
        switchToHttp: () => ({
          getRequest: () => ({ authUser: { ...author, role } }),
        }),
      }) as never;
    expect(roleGuard.canActivate(makeContext(UserRole.RegisteredUser))).toBe(
      true,
    );
    expect(() =>
      roleGuard.canActivate(makeContext(UserRole.HotelModerator)),
    ).toThrow(ForbiddenException);
  });

  it.each([
    ['missing title', { body: 'Body' }, 'title'],
    ['blank title', { title: '   ', body: 'Body' }, 'title'],
    ['missing body', { title: 'Title' }, 'body'],
    ['blank body', { title: 'Title', body: '  ' }, 'body'],
    [
      'unsupported status',
      { title: 'Title', body: 'Body', status: 'Scheduled' },
      'status',
    ],
  ])('validates %s (%s)', async (_label, input, property) => {
    const instance = plainToInstance(CreateBlogPostDto, input);
    const errors = await validate(instance);
    expect(errors.map((error) => error.property)).toContain(property);
  });

  it.each([
    ['too many tags', ['a', 'b', 'c', 'd', 'e', 'f']],
    ['tag over 30 chars', ['a'.repeat(31)]],
    ['duplicate normalized tags', ['Cairo', ' cairo ']],
    ['empty tag', ['   ']],
  ])('validates %s on create', async (_label, tags) => {
    const dto = plainToInstance(CreateBlogPostDto, {
      title: 'Post',
      body: 'Body',
      tags,
    });
    await expect(validate(dto)).resolves.not.toHaveLength(0);
  });

  it('normalizes valid tag arrays and multipart JSON tag arrays', async () => {
    const jsonDto = plainToInstance(CreateBlogPostDto, {
      title: 'Post',
      body: 'Body',
      tags: [' Cairo ', 'TRAVEL'],
    });
    const multipartDto = plainToInstance(UpdateBlogPostDto, {
      tags: '[" Cairo ","TRAVEL"]',
    });
    expect(jsonDto.tags).toEqual(['cairo', 'travel']);
    expect(multipartDto.tags).toEqual(['cairo', 'travel']);
    await expect(validate(jsonDto)).resolves.toHaveLength(0);
    await expect(validate(multipartDto)).resolves.toHaveLength(0);
  });

  it.each([
    ['blank title', { title: '   ' }, 'title'],
    ['blank body', { body: '   ' }, 'body'],
    ['null title', { title: null }, 'title'],
    ['null tags', { tags: null }, 'tags'],
    ['too many tags', { tags: ['a', 'b', 'c', 'd', 'e', 'f'] }, 'tags'],
  ])('rejects %s on post edit', async (_label, input, property) => {
    const dto = plainToInstance(UpdateBlogPostDto, input);
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain(property);
  });

  it('validates public pagination and optional tag filters', async () => {
    const valid = plainToInstance(ListPublishedPostsQueryDto, {
      page: '2',
      limit: '50',
      tag: ' Cairo ',
    });
    expect(valid.page).toBe(2);
    expect(valid.limit).toBe(50);
    expect(valid.tag).toBe('Cairo');
    await expect(validate(valid)).resolves.toHaveLength(0);

    const invalid = plainToInstance(ListPublishedPostsQueryDto, {
      page: '0',
      limit: '101',
      tag: ' ',
      search: '   ',
      q: 'a'.repeat(101),
    });
    const errors = await validate(invalid);
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['page', 'limit', 'tag', 'search', 'q']),
    );
  });

  it('keeps public browsing, search, and published detail routes unauthenticated', () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        BlogController.prototype.findPublished,
      ),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        BlogController.prototype.searchPublished,
      ),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        BlogController.prototype.findPublishedById,
      ),
    ).toBeUndefined();
  });

  it('protects listing, editing, deletion, and comment creation with registered-user authentication', () => {
    for (const handler of [
      'listMine',
      'findMineForEdit',
      'update',
      'delete',
      'attachImages',
      'removeImage',
      'attachItinerary',
      'createComment',
      'likePost',
      'unlikePost',
    ] as const) {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        BlogController.prototype[handler],
      ) as Function[];
      const roles = Reflect.getMetadata(
        REQUIRED_ROLES_METADATA,
        BlogController.prototype[handler],
      );
      expect(guards).toEqual(
        expect.arrayContaining([AccessTokenGuard, RoleGuard]),
      );
      expect(roles).toEqual([UserRole.RegisteredUser]);
    }
    for (const handler of ['findOwnedComment', 'updateComment', 'deleteComment'] as const) {
      const guards = Reflect.getMetadata(
        GUARDS_METADATA,
        BlogCommentsController.prototype[handler],
      ) as Function[];
      const roles = Reflect.getMetadata(
        REQUIRED_ROLES_METADATA,
        BlogCommentsController.prototype[handler],
      );
      expect(guards).toEqual(
        expect.arrayContaining([AccessTokenGuard, RoleGuard]),
      );
      expect(roles).toEqual([UserRole.RegisteredUser]);
    }
  });

  it.each([
    ['blank comment', '   '],
    ['comment over 500 characters', 'a'.repeat(501)],
    ['missing comment', undefined],
  ])('validates %s', async (_label, content) => {
    const createDto = plainToInstance(CreateBlogCommentDto, { content });
    const updateDto = plainToInstance(UpdateBlogCommentDto, { content });
    const createErrors = await validate(createDto);
    const updateErrors = await validate(updateDto);
    expect(createErrors.map((error) => error.property)).toContain('content');
    expect(updateErrors.map((error) => error.property)).toContain('content');
  });

  it('accepts comment content with 1 to 500 trimmed characters', async () => {
    const dto = plainToInstance(CreateBlogCommentDto, { content: ` ${'x'.repeat(500)} ` });
    const editDto = plainToInstance(UpdateBlogCommentDto, { content: ` ${'x'.repeat(500)} ` });
    expect(dto.content).toHaveLength(500);
    expect(editDto.content).toHaveLength(500);
    await expect(validate(dto)).resolves.toHaveLength(0);
    await expect(validate(editDto)).resolves.toHaveLength(0);
  });

  it('attaches images to an owned post via GEN-08 MediaUploadService and persists references (BLG-10)', async () => {
    const postId = new Types.ObjectId();
    const existingPost = storedPost({
      _id: postId,
      title: 'Trip photos',
      body: 'Gallery',
      status: BlogPostStatus.Published,
      authorId: author.id,
      images: [{ assetId: 'asset-1', url: '/api/media/files/1.png' }],
    });
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(existingPost),
    });
    media.upload.mockResolvedValue({
      images: [{ id: 'asset-2', url: '/api/media/files/2.png' }],
    });
    const updatedPost = {
      ...existingPost,
      images: [
        { assetId: 'asset-1', url: '/api/media/files/1.png' },
        { assetId: 'asset-2', url: '/api/media/files/2.png' },
      ],
    };
    posts.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue(updatedPost),
    });

    const files = [
      { buffer: Buffer.from('png-data'), mimetype: 'image/png', size: 8 },
    ];
    const result = await service.attachImages(postId.toString(), author, files);

    expect(media.upload).toHaveBeenCalledWith(
      MediaEntityType.BlogPost,
      postId.toString(),
      author.id,
      files,
    );
    expect(posts.findOneAndUpdate).toHaveBeenCalledWith(
      {
        _id: postId,
        authorId: author.id,
        deletedAt: null,
        'images.4': { $exists: false },
      },
      {
        $push: {
          images: {
            $each: [{ assetId: 'asset-2', url: '/api/media/files/2.png' }],
          },
        },
      },
      { returnDocument: 'after', runValidators: true },
    );
    expect(result.images).toEqual([
      { assetId: 'asset-1', url: '/api/media/files/1.png' },
      { assetId: 'asset-2', url: '/api/media/files/2.png' },
    ]);
  });

  it('rejects attaching images when no files are sent or the post would exceed 5 images (BLG-10)', async () => {
    const postId = new Types.ObjectId();
    const postWithFourImages = storedPost({
      _id: postId,
      authorId: author.id,
      images: [
        { assetId: '1', url: '/1.png' },
        { assetId: '2', url: '/2.png' },
        { assetId: '3', url: '/3.png' },
        { assetId: '4', url: '/4.png' },
      ],
    });
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(postWithFourImages),
    });

    await expect(
      service.attachImages(postId.toString(), author, []),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.attachImages(postId.toString(), author, [
        { buffer: Buffer.from('a'), mimetype: 'image/png', size: 1 },
        { buffer: Buffer.from('b'), mimetype: 'image/png', size: 1 },
      ]),
    ).rejects.toThrow(BadRequestException);
    expect(media.upload).not.toHaveBeenCalled();
  });

  it('cleans up uploaded images if persisting attached images to the post fails (BLG-10)', async () => {
    const postId = new Types.ObjectId();
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(
        storedPost({ _id: postId, authorId: author.id, images: [] }),
      ),
    });
    media.upload.mockResolvedValue({
      images: [{ id: 'asset-new', url: '/api/media/files/new.jpg' }],
    });
    posts.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockRejectedValue(new Error('write failure')),
    });

    await expect(
      service.attachImages(postId.toString(), author, [
        { buffer: Buffer.from('jpg'), mimetype: 'image/jpeg', size: 3 },
      ]),
    ).rejects.toThrow('write failure');
    expect(media.removeForEntity).toHaveBeenCalledWith(
      'asset-new',
      MediaEntityType.BlogPost,
      postId.toString(),
    );
  });

  it('rejects attaching or removing images on invalid post IDs or posts not owned by the caller (BLG-10)', async () => {
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    const otherPostId = new Types.ObjectId().toString();

    await expect(
      service.attachImages('invalid-id', author, [
        { buffer: Buffer.from('img'), mimetype: 'image/png', size: 3 },
      ]),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.attachImages(otherPostId, author, [
        { buffer: Buffer.from('img'), mimetype: 'image/png', size: 3 },
      ]),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.removeImage('invalid-id', 'asset-1', author),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.removeImage(otherPostId, 'asset-1', author),
    ).rejects.toThrow(NotFoundException);

    expect(media.upload).not.toHaveBeenCalled();
    expect(media.removeForEntity).not.toHaveBeenCalled();
  });

  it('removes an existing image from an owned post and cleans it up via MediaUploadService (BLG-10)', async () => {
    const postId = new Types.ObjectId();
    const existingPost = storedPost({
      _id: postId,
      authorId: author.id,
      images: [
        { assetId: 'asset-1', url: '/api/media/files/1.png' },
        { assetId: 'asset-2', url: '/api/media/files/2.png' },
      ],
    });
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(existingPost),
    });
    posts.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        ...existingPost,
        images: [{ assetId: 'asset-2', url: '/api/media/files/2.png' }],
      }),
    });

    const result = await service.removeImage(
      postId.toString(),
      'asset-1',
      author,
    );

    expect(media.removeForEntity).toHaveBeenCalledWith(
      'asset-1',
      MediaEntityType.BlogPost,
      postId.toString(),
    );
    expect(posts.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: postId, authorId: author.id, deletedAt: null },
      { $pull: { images: { assetId: 'asset-1' } } },
      { returnDocument: 'after' },
    );
    expect(result.images).toEqual([
      { assetId: 'asset-2', url: '/api/media/files/2.png' },
    ]);
  });

  it('does not remove media assets that are not attached to the specified post (BLG-10)', async () => {
    const postId = new Types.ObjectId();
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(
        storedPost({
          _id: postId,
          authorId: author.id,
          images: [{ assetId: 'asset-1', url: '/api/media/files/1.png' }],
        }),
      ),
    });

    await expect(
      service.removeImage(postId.toString(), 'other-entity-asset', author),
    ).rejects.toThrow(NotFoundException);
    expect(media.removeForEntity).not.toHaveBeenCalled();
  });

  it('attaches an owned itinerary to an owned blog post and persists the reference (BLG-13)', async () => {
    const postId = new Types.ObjectId();
    const itineraryId = new Types.ObjectId();
    const startDate = new Date('2026-12-01T00:00:00Z');
    const existingPost = storedPost({
      _id: postId,
      title: 'Egypt Itinerary Story',
      body: 'Full trip notes',
      status: BlogPostStatus.Published,
      authorId: author.id,
    });
    const ownedItinerary = {
      _id: itineraryId,
      title: '7 Days in Egypt',
      countries: ['EG'],
      startDate,
      ownerId: author.id,
      visibility: 'Public',
      days: [{ _id: new Types.ObjectId(), cityId: 'CAI', notes: 'Day 1' }],
      numberOfDays: 1,
    };

    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(existingPost),
    });
    itineraries.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(ownedItinerary),
    });
    posts.findOneAndUpdate.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        ...existingPost,
        itineraryId: itineraryId.toString(),
      }),
    });

    const result = await service.attachItinerary(postId.toString(), author, {
      itineraryId: ` ${itineraryId.toString()} `,
    });

    expect(itineraries.findOne).toHaveBeenCalledWith({ _id: itineraryId });
    expect(posts.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: postId, authorId: author.id, deletedAt: null },
      { $set: { itineraryId: itineraryId.toString() } },
      { returnDocument: 'after', runValidators: true },
    );
    expect(result).toMatchObject({
      id: postId.toString(),
      itineraryId: itineraryId.toString(),
      itinerary: {
        id: itineraryId.toString(),
        title: '7 Days in Egypt',
        countries: ['EG'],
        startDate,
        numberOfDays: 1,
        visibility: 'Public',
      },
    });
  });

  it('returns the attached public itinerary when retrieving a published post by ID (BLG-13)', async () => {
    const postId = new Types.ObjectId();
    const itineraryId = new Types.ObjectId();
    const startDate = new Date('2026-12-05T00:00:00Z');
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(
        storedPost({
          _id: postId,
          title: 'Nile Cruise',
          body: 'Detailed route',
          status: BlogPostStatus.Published,
          authorId: author.id,
          itineraryId: itineraryId.toString(),
        }),
      ),
    });
    itineraries.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: itineraryId,
        title: 'Luxor to Aswan',
        countries: ['EG'],
        startDate,
        ownerId: author.id,
        visibility: 'Public',
        days: [
          { _id: new Types.ObjectId(), cityId: 'LXR', notes: '' },
          { _id: new Types.ObjectId(), cityId: 'ASW', notes: '' },
        ],
      }),
    });

    const detail = await service.findPublishedById(postId.toString());
    expect(detail).toMatchObject({
      id: postId.toString(),
      itineraryId: itineraryId.toString(),
      itinerary: {
        id: itineraryId.toString(),
        title: 'Luxor to Aswan',
        countries: ['EG'],
        startDate,
        numberOfDays: 2,
        visibility: 'Public',
      },
      comments: [],
    });
  });

  it('respects itinerary visibility rules and handles missing or invalid itinerary references safely on retrieval (BLG-13)', async () => {
    const postId = new Types.ObjectId();
    const itineraryId = new Types.ObjectId();

    // 1. Private itinerary is not exposed on public post retrieval
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(
        storedPost({
          _id: postId,
          title: 'Post with private itinerary',
          body: 'Story',
          status: BlogPostStatus.Published,
          authorId: author.id,
          itineraryId: itineraryId.toString(),
        }),
      ),
    });
    itineraries.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: itineraryId,
        title: 'Secret Plan',
        countries: ['EG'],
        startDate: new Date('2026-12-01T00:00:00Z'),
        ownerId: author.id,
        visibility: 'Private',
        days: [],
      }),
    });

    const privateResult = await service.findPublishedById(postId.toString());
    expect(privateResult.itineraryId).toBeNull();
    expect(privateResult.itinerary).toBeNull();

    // 2. Deleted/missing itinerary reference is handled safely without failing post retrieval
    itineraries.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    const missingResult = await service.findPublishedById(postId.toString());
    expect(missingResult.id).toBe(postId.toString());
    expect(missingResult.itineraryId).toBeNull();
    expect(missingResult.itinerary).toBeNull();

    // 3. Malformed legacy itinerary reference is handled safely
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(
        storedPost({
          _id: postId,
          title: 'Post with malformed itineraryId',
          body: 'Story',
          status: BlogPostStatus.Published,
          authorId: author.id,
          itineraryId: 'not-an-object-id',
        }),
      ),
    });
    const invalidRefResult = await service.findPublishedById(postId.toString());
    expect(invalidRefResult.id).toBe(postId.toString());
    expect(invalidRefResult.itineraryId).toBeNull();
    expect(invalidRefResult.itinerary).toBeNull();
  });

  it('does not expose a hidden attached itinerary through a public post', async () => {
    const postId = new Types.ObjectId();
    const itineraryId = new Types.ObjectId();
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(
        storedPost({
          _id: postId,
          status: BlogPostStatus.Published,
          authorId: author.id,
          itineraryId: itineraryId.toString(),
        }),
      ),
    });
    itineraries.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: itineraryId,
        title: 'Hidden plan',
        countries: ['EG'],
        startDate: new Date('2026-12-01T00:00:00Z'),
        ownerId: author.id,
        visibility: 'Public',
        isHidden: true,
        days: [],
      }),
    });

    const result = await service.findPublishedById(postId.toString());
    expect(result.itineraryId).toBeNull();
    expect(result.itinerary).toBeNull();
  });

  it('rejects invalid itinerary references, itineraries owned by another user, and unauthorized post modifications (BLG-13)', async () => {
    const postId = new Types.ObjectId();
    const itineraryId = new Types.ObjectId();

    // Another author's post or missing post -> 404 before itinerary lookup
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(
      service.attachItinerary('invalid-post-id', author, {
        itineraryId: itineraryId.toString(),
      }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      service.attachItinerary(postId.toString(), author, {
        itineraryId: itineraryId.toString(),
      }),
    ).rejects.toThrow(NotFoundException);
    expect(itineraries.findOne).not.toHaveBeenCalled();

    // Post is owned by caller, but itineraryId is malformed -> 400 Bad Request
    posts.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(
        storedPost({ _id: postId, authorId: author.id }),
      ),
    });
    await expect(
      service.attachItinerary(postId.toString(), author, {
        itineraryId: 'not-a-valid-objectid',
      }),
    ).rejects.toThrow(BadRequestException);

    // Itinerary does not exist -> 404 Not Found
    itineraries.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue(null),
    });
    await expect(
      service.attachItinerary(postId.toString(), author, {
        itineraryId: itineraryId.toString(),
      }),
    ).rejects.toThrow(NotFoundException);

    // Itinerary belongs to another user -> 404 Not Found
    itineraries.findOne.mockReturnValue({
      exec: jest.fn().mockResolvedValue({
        _id: itineraryId,
        title: 'Someone Else Trip',
        countries: ['EG'],
        startDate: new Date(),
        ownerId: 'different-owner',
        visibility: 'Public',
        days: [],
      }),
    });
    await expect(
      service.attachItinerary(postId.toString(), author, {
        itineraryId: itineraryId.toString(),
      }),
    ).rejects.toThrow(NotFoundException);
    expect(posts.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('validates AttachBlogItineraryDto (BLG-13)', async () => {
    const valid = plainToInstance(AttachBlogItineraryDto, {
      itineraryId: '  65f1a2b3c4d5e6f7a8b9c0d1  ',
    });
    expect(valid.itineraryId).toBe('65f1a2b3c4d5e6f7a8b9c0d1');
    await expect(validate(valid)).resolves.toHaveLength(0);

    for (const bad of [{}, { itineraryId: '' }, { itineraryId: '   ' }]) {
      const invalid = plainToInstance(AttachBlogItineraryDto, bad);
      const errors = await validate(invalid);
      expect(errors.map((e) => e.property)).toContain('itineraryId');
    }
  });
});
