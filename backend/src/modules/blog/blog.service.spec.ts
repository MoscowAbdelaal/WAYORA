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
import { UserRole } from '../auth/schemas/user.schema';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { RoleGuard } from '../authorization/role.guard';
import { REQUIRED_ROLES_METADATA } from '../authorization/roles.decorator';
import { MediaEntityType } from '../media/media.constants';
import { MediaUploadService } from '../media/media-upload.service';
import { CreateBlogPostDto } from './dto/create-blog-post.dto';
import { ListPublishedPostsQueryDto } from './dto/list-published-posts-query.dto';
import { BlogController } from './blog.controller';
import { BlogPost, BlogPostStatus } from './schemas/blog-post.schema';
import { BlogService } from './blog.service';
import { UpdateBlogPostDto } from './dto/update-blog-post.dto';

describe('BlogService (BLG-01)', () => {
  const author: AuthenticatedUser = {
    id: 'author-1',
    name: 'Writer',
    email: 'writer@example.com',
    role: UserRole.RegisteredUser,
    mustChangePassword: false,
  };
  let posts: Record<string, jest.Mock>;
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
    media = {
      upload: jest.fn(),
      removeForEntity: jest.fn().mockResolvedValue({ message: 'removed' }),
    };
    service = new BlogService(
      media as unknown as MediaUploadService,
      posts as unknown as Model<BlogPost>,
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
      tags: /^Cairo$/i,
    });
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

  it('returns published post details, including author identity and an empty comments list', async () => {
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
    });
    const errors = await validate(invalid);
    expect(errors.map((error) => error.property)).toEqual(
      expect.arrayContaining(['page', 'limit', 'tag']),
    );
  });

  it('keeps public browsing and published detail routes unauthenticated', () => {
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        BlogController.prototype.findPublished,
      ),
    ).toBeUndefined();
    expect(
      Reflect.getMetadata(
        GUARDS_METADATA,
        BlogController.prototype.findPublishedById,
      ),
    ).toBeUndefined();
  });

  it('protects listing, editing, and deletion with registered-user authentication', () => {
    for (const handler of ['listMine', 'update', 'delete'] as const) {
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
  });
});
