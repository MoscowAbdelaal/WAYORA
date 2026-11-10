import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ForbiddenException } from '@nestjs/common';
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
import { BlogController } from './blog.controller';
import { BlogPost, BlogPostStatus } from './schemas/blog-post.schema';
import { BlogService } from './blog.service';

describe('BlogService (BLG-01)', () => {
  const author: AuthenticatedUser = {
    id: 'author-1',
    name: 'Writer',
    email: 'writer@example.com',
    role: UserRole.RegisteredUser,
    mustChangePassword: false,
  };
  let posts: { create: jest.Mock; find: jest.Mock };
  let media: { upload: jest.Mock; removeForEntity: jest.Mock };
  let service: BlogService;

  beforeEach(() => {
    posts = { create: jest.fn(), find: jest.fn() };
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

  it('queries only Published posts for the public list', async () => {
    const published = storedPost({
      title: 'Public',
      body: 'Story',
      status: BlogPostStatus.Published,
      authorId: author.id,
    });
    const exec = jest.fn().mockResolvedValue([published]);
    const sort = jest.fn().mockReturnValue({ exec });
    posts.find.mockReturnValue({ sort });
    await expect(service.findPublished()).resolves.toHaveLength(1);
    expect(posts.find).toHaveBeenCalledWith({
      status: BlogPostStatus.Published,
    });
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
});
