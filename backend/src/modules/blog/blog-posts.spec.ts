import {
  BadRequestException,
  ExecutionContext,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Types } from 'mongoose';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { AuthenticatedUser, AuthSessionService } from '../auth/auth-session.service';
import { AccountStatus, UserRole } from '../auth/schemas/user.schema';
import { RoleGuard } from '../authorization/role.guard';
import { MediaEntityType } from '../media/media.constants';
import { MediaUploadService } from '../media/media-upload.service';
import { BlogPostsController } from './blog-posts.controller';
import { BlogPostsService } from './blog-posts.service';
import { CreateBlogPostDto } from './dto/create-blog-post.dto';
import { BlogPostDocument, BlogPostStatus } from './schemas/blog-post.schema';

interface InMemoryPostRecord {
  _id: Types.ObjectId;
  authorId: string;
  authorName: string;
  title: string;
  body: string;
  status: BlogPostStatus;
  tags: string[];
  images: Array<{ id: string; url: string; mimeType?: string; size?: number }>;
  publishedAt: Date | null;
  likesCount: number;
  likedBy: string[];
  commentsCount: number;
  isHidden: boolean;
  createdAt: Date;
  updatedAt: Date;
  save: () => Promise<InMemoryPostRecord>;
}

function createInMemoryPostModel() {
  const store: InMemoryPostRecord[] = [];

  const matchesFilter = (doc: InMemoryPostRecord, filter: Record<string, any>): boolean => {
    if (filter.status && doc.status !== filter.status) return false;
    if (filter.isHidden?.$ne === true && doc.isHidden === true) return false;
    if (filter.authorId && doc.authorId !== filter.authorId) return false;
    if (filter.tags && !doc.tags.includes(filter.tags)) return false;
    if (Array.isArray(filter.$or)) {
      const matchedOr = filter.$or.some((clause: Record<string, RegExp>) => {
        if (clause.title && clause.title.test(doc.title)) return true;
        if (clause.body && clause.body.test(doc.body)) return true;
        if (clause.tags && doc.tags.some((t) => clause.tags.test(t))) return true;
        return false;
      });
      if (!matchedOr) return false;
    }
    return true;
  };

  return {
    store,
    create: jest.fn(async (payload: Partial<InMemoryPostRecord>) => {
      const now = new Date();
      const record: InMemoryPostRecord = {
        _id: new Types.ObjectId(),
        authorId: payload.authorId!,
        authorName: payload.authorName ?? 'Traveler',
        title: payload.title!,
        body: payload.body!,
        status: payload.status ?? BlogPostStatus.Draft,
        tags: payload.tags ?? [],
        images: payload.images ?? [],
        publishedAt: payload.publishedAt ?? null,
        likesCount: payload.likesCount ?? 0,
        likedBy: payload.likedBy ?? [],
        commentsCount: payload.commentsCount ?? 0,
        isHidden: payload.isHidden ?? false,
        createdAt: now,
        updatedAt: now,
        save: async function () {
          this.updatedAt = new Date();
          return this;
        },
      };
      store.push(record);
      return record as unknown as BlogPostDocument;
    }),
    findById: jest.fn((id: string) => ({
      exec: async () =>
        (store.find((item) => item._id.toString() === id) as unknown as BlogPostDocument) ?? null,
    })),
    find: jest.fn((filter: Record<string, any> = {}) => {
      let results = store.filter((doc) => matchesFilter(doc, filter));
      const chain = {
        sort: jest.fn(() => chain),
        skip: jest.fn((n: number) => {
          results = results.slice(n);
          return chain;
        }),
        limit: jest.fn((n: number) => {
          results = results.slice(0, n);
          return chain;
        }),
        exec: jest.fn(async () => results as unknown as BlogPostDocument[]),
      };
      return chain;
    }),
    countDocuments: jest.fn((filter: Record<string, any> = {}) => ({
      exec: async () => store.filter((doc) => matchesFilter(doc, filter)).length,
    })),
  };
}

describe('BLG-01: Blog Post Creation, Drafts and Publishing', () => {
  const authorOne: AuthenticatedUser = {
    id: new Types.ObjectId().toString(),
    email: 'ritaj@wayora.com',
    role: UserRole.RegisteredUser,
    status: AccountStatus.Active,
    mustChangePassword: false,
    sessionId: 'session-1',
  };

  const authorTwo: AuthenticatedUser = {
    id: new Types.ObjectId().toString(),
    email: 'other@wayora.com',
    role: UserRole.RegisteredUser,
    status: AccountStatus.Active,
    mustChangePassword: false,
    sessionId: 'session-2',
  };

  const hotelModerator: AuthenticatedUser = {
    id: new Types.ObjectId().toString(),
    email: 'mod@wayora.com',
    role: UserRole.HotelModerator,
    status: AccountStatus.Active,
    mustChangePassword: false,
    sessionId: 'session-3',
  };

  let postModel: ReturnType<typeof createInMemoryPostModel>;
  let userModel: { findById: jest.Mock };
  let mediaUploadService: { upload: jest.Mock };
  let service: BlogPostsService;
  let controller: BlogPostsController;
  let validationPipe: ValidationPipe;

  beforeEach(() => {
    postModel = createInMemoryPostModel();
    userModel = {
      findById: jest.fn((id: string) => ({
        select: () => ({
          lean: () => ({
            exec: async () =>
              id === authorOne.id
                ? { name: 'Ritaj Mohamed', email: authorOne.email }
                : { name: 'Other Traveler', email: authorTwo.email },
          }),
        }),
      })),
    };
    mediaUploadService = {
      upload: jest.fn(async (entityType: MediaEntityType, entityId: string) => ({
        images: [
          {
            id: new Types.ObjectId().toString(),
            entityType,
            entityId,
            mimeType: 'image/jpeg',
            size: 4096,
            url: 'http://localhost:4000/api/media/files/sample.jpg',
          },
        ],
      })),
    };

    service = new BlogPostsService(
      postModel as any,
      userModel as any,
      mediaUploadService as unknown as MediaUploadService,
    );
    controller = new BlogPostsController(service);
    validationPipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });
  });

  describe('Creating Draft and Published Posts', () => {
    it('allows an authenticated Registered User to create a valid Draft post by default', async () => {
      const dto = await validationPipe.transform(
        {
          title: '  My First Cairo Draft  ',
          body: '  Day 1 notes at the Egyptian Museum.  ',
          tags: ['Cairo', 'Egypt', 'cairo'],
        },
        { type: 'body', metatype: CreateBlogPostDto },
      );

      const result = await controller.createPost({ authUser: authorOne } as any, dto);

      expect(result.id).toBeDefined();
      expect(result.title).toBe('My First Cairo Draft');
      expect(result.body).toBe('Day 1 notes at the Egyptian Museum.');
      expect(result.status).toBe(BlogPostStatus.Draft);
      expect(result.publishedAt).toBeNull();
      expect(result.author).toEqual({
        id: authorOne.id,
        name: 'Ritaj Mohamed',
      });
      expect(result.tags).toEqual(['cairo', 'egypt']);
    });

    it('allows an authenticated Registered User to create a Published post directly', async () => {
      const dto = await validationPipe.transform(
        {
          title: 'Ultimate Guide to Aswan',
          body: 'Sail on a felucca at sunset and visit Philae Temple.',
          status: BlogPostStatus.Published,
          tags: ['aswan', 'nile'],
          images: [
            {
              id: '67295d9c4b1e8a0012345678',
              url: 'http://localhost:4000/api/media/files/aswan.jpg',
              mimeType: 'image/jpeg',
              size: 12000,
            },
          ],
        },
        { type: 'body', metatype: CreateBlogPostDto },
      );

      const result = await controller.createPost({ authUser: authorOne } as any, dto);

      expect(result.status).toBe(BlogPostStatus.Published);
      expect(result.publishedAt).not.toBeNull();
      expect(result.author.id).toBe(authorOne.id);
      expect(result.images).toHaveLength(1);
      expect(result.images[0].url).toBe('http://localhost:4000/api/media/files/aswan.jpg');
    });
  });

  describe('Validation of Required Fields, Tags, Images, and States', () => {
    it('rejects missing or whitespace-only titles', async () => {
      await expect(
        validationPipe.transform(
          { title: '   ', body: 'Valid body text' },
          { type: 'body', metatype: CreateBlogPostDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects missing or whitespace-only bodies', async () => {
      await expect(
        validationPipe.transform(
          { title: 'Valid Title', body: '' },
          { type: 'body', metatype: CreateBlogPostDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects unsupported post states', async () => {
      await expect(
        validationPipe.transform(
          {
            title: 'Valid Title',
            body: 'Valid Body',
            status: 'Archived',
          },
          { type: 'body', metatype: CreateBlogPostDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects more than 5 tags', async () => {
      await expect(
        validationPipe.transform(
          {
            title: 'Valid Title',
            body: 'Valid Body',
            tags: ['one', 'two', 'three', 'four', 'five', 'six'],
          },
          { type: 'body', metatype: CreateBlogPostDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects more than 5 images', async () => {
      const sixImages = Array.from({ length: 6 }, (_, idx) => ({
        id: `id-${idx}`,
        url: `http://localhost:4000/api/media/files/${idx}.jpg`,
      }));

      await expect(
        validationPipe.transform(
          {
            title: 'Valid Title',
            body: 'Valid Body',
            images: sixImages,
          },
          { type: 'body', metatype: CreateBlogPostDto },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('Draft Visibility vs Published Queries & Ownership', () => {
    it('excludes Draft posts from public published-post queries and returns only Published posts', async () => {
      const draftPost = await service.createPost(authorOne, {
        title: 'Secret Draft Itinerary Story',
        body: 'Still working on this draft.',
        status: BlogPostStatus.Draft,
        tags: ['cairo'],
      });

      const publishedPost = await service.createPost(authorOne, {
        title: 'Published Cairo Food Tour',
        body: 'Koshary and hawawshi spots in downtown Cairo.',
        status: BlogPostStatus.Published,
        tags: ['cairo', 'food'],
      });

      const publicFeed = await controller.findPublishedPosts({});
      expect(publicFeed.posts).toHaveLength(1);
      expect(publicFeed.posts[0].id).toBe(publishedPost.id);
      expect(publicFeed.posts.some((p) => p.id === draftPost.id)).toBe(false);

      // Public get-by-id must reject Draft with 404 NotFoundException
      await expect(controller.findPublishedPostById(draftPost.id)).rejects.toThrow(
        NotFoundException,
      );

      // Public get-by-id returns Published post
      const fetchedPublished = await controller.findPublishedPostById(publishedPost.id);
      expect(fetchedPublished.id).toBe(publishedPost.id);
    });

    it('returns both Draft and Published posts to the owning author in GET /api/posts/mine', async () => {
      await service.createPost(authorOne, {
        title: 'Author 1 Draft',
        body: 'Draft content',
        status: BlogPostStatus.Draft,
      });
      await service.createPost(authorOne, {
        title: 'Author 1 Published',
        body: 'Published content',
        status: BlogPostStatus.Published,
      });
      await service.createPost(authorTwo, {
        title: 'Author 2 Draft',
        body: 'Other user draft',
        status: BlogPostStatus.Draft,
      });

      const authorOnePosts = await controller.findMyPosts({ authUser: authorOne } as any, {});
      expect(authorOnePosts.posts).toHaveLength(2);
      expect(authorOnePosts.posts.every((p) => p.author.id === authorOne.id)).toBe(true);
    });

    it('allows the post owner to publish a Draft and enforces ownership against other users', async () => {
      const draft = await service.createPost(authorOne, {
        title: 'Draft Ready to Publish',
        body: 'Complete travel story.',
        status: BlogPostStatus.Draft,
      });

      // Another user cannot publish authorOne's draft
      await expect(
        controller.publishPost({ authUser: authorTwo } as any, draft.id),
      ).rejects.toThrow(ForbiddenException);

      // Owner can publish the draft
      const published = await controller.publishPost({ authUser: authorOne } as any, draft.id);
      expect(published.status).toBe(BlogPostStatus.Published);
      expect(published.publishedAt).not.toBeNull();

      // Now appears in public published-post queries
      const publicList = await controller.findPublishedPosts({ authorId: authorOne.id });
      expect(publicList.posts).toHaveLength(1);
      expect(publicList.posts[0].id).toBe(draft.id);
    });

    it('coordinates image attachment with MediaUploadService and enforces ownership', async () => {
      const draft = await service.createPost(authorOne, {
        title: 'Post With Uploaded Photo',
        body: 'Testing shared media upload integration.',
      });

      const fakeFile = {
        buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
        mimetype: 'image/jpeg',
        size: 4096,
      };

      await expect(
        controller.attachImages(
          { authUser: authorTwo, uploadedMediaFiles: [fakeFile] } as any,
          draft.id,
        ),
      ).rejects.toThrow(ForbiddenException);

      const updated = await controller.attachImages(
        { authUser: authorOne, uploadedMediaFiles: [fakeFile] } as any,
        draft.id,
      );

      expect(mediaUploadService.upload).toHaveBeenCalledWith(
        MediaEntityType.BlogPost,
        draft.id,
        authorOne.id,
        [fakeFile],
      );
      expect(updated.images).toHaveLength(1);
    });
  });

  describe('Authentication & Role Authorization Restrictions', () => {
    it('rejects unauthenticated requests via AccessTokenGuard with 401 Unauthorized', async () => {
      const guard = new AccessTokenGuard(
        { authenticateAccessToken: jest.fn() } as unknown as AuthSessionService,
        new Reflector(),
      );

      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({ headers: {}, cookies: {} }),
        }),
        getHandler: () => controller.createPost,
        getClass: () => BlogPostsController,
      } as unknown as ExecutionContext;

      await expect(guard.canActivate(mockContext)).rejects.toThrow(UnauthorizedException);
    });

    it('rejects non-RegisteredUser roles (e.g., HotelModerator) from creating posts', async () => {
      const roleGuard = new RoleGuard(new Reflector());
      const mockContext = {
        switchToHttp: () => ({
          getRequest: () => ({ authUser: hotelModerator }),
        }),
        getHandler: () => controller.createPost,
        getClass: () => BlogPostsController,
      } as unknown as ExecutionContext;

      expect(() => roleGuard.canActivate(mockContext)).toThrow(ForbiddenException);

      await expect(
        service.createPost(hotelModerator, {
          title: 'Mod Post',
          body: 'Should be forbidden',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });
});
