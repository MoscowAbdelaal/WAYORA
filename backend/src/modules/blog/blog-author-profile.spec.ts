import {
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Types } from 'mongoose';
import { AccountStatus, UserRole } from '../auth/schemas/user.schema';
import { REQUIRED_ROLES_METADATA } from '../authorization/roles.decorator';
import { BlogAuthorsController } from './blog.controller';
import { BlogService } from './blog.service';
import { BlogPostStatus } from './schemas/blog-post.schema';

describe('Public Blog Author Profile API (BLG-12)', () => {
  const authorId = '65f1a2b3c4d5e6f7a8b9c0d1';
  const joinedAt = new Date('2026-01-15T10:00:00.000Z');
  const publicItineraryId = '65f1a2b3c4d5e6f7a8b9c0d2';
  const privateItineraryId = '65f1a2b3c4d5e6f7a8b9c0d3';
  const postId = '65f1a2b3c4d5e6f7a8b9c0d4';

  const makeAuthorDoc = (overrides: Record<string, unknown> = {}) => ({
    _id: new Types.ObjectId(authorId),
    name: 'Ritaj Traveler',
    createdAt: joinedAt,
    status: AccountStatus.Active,
    email: 'private@example.com',
    phoneNumber: '+201000000000',
    passwordHash: 'secret-hash',
    preferredCurrency: 'EGP',
    role: UserRole.RegisteredUser,
    mustChangePassword: false,
    termsAndPrivacyConsent: true,
    ...overrides,
  });

  const makePostDoc = (overrides: Record<string, unknown> = {}) => ({
    _id: new Types.ObjectId(postId),
    title: 'Exploring Cairo',
    body: 'A wonderful guide to Cairo sights and food.',
    tags: ['cairo', 'egypt'],
    status: BlogPostStatus.Published,
    authorId,
    images: [],
    likeCount: 5,
    commentCount: 2,
    deletedAt: null,
    isHidden: false,
    createdAt: new Date('2026-05-01T12:00:00.000Z'),
    updatedAt: new Date('2026-05-01T12:00:00.000Z'),
    ...overrides,
  });

  const makeItineraryDoc = (overrides: Record<string, unknown> = {}) => ({
    _id: new Types.ObjectId(publicItineraryId),
    title: '7 Days in Egypt',
    countries: ['EG'],
    startDate: new Date('2026-06-01T00:00:00.000Z'),
    ownerId: new Types.ObjectId(authorId),
    visibility: 'Public' as const,
    isHidden: false,
    numberOfDays: 7,
    days: [
      {
        cityId: 'cairo',
        notes: 'Private internal note',
        activities: [],
        bookingLinks: [{ bookingId: 'secret-booking' }],
        budgetEntries: [{ amount: 500 }],
      },
    ],
    transportCosts: [{ amount: 200 }],
    createdAt: new Date('2026-04-01T09:00:00.000Z'),
    updatedAt: new Date('2026-04-02T09:00:00.000Z'),
    ...overrides,
  });

  const buildFindChain = (records: unknown[]) => {
    const chain = {
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue(records),
    };
    return chain;
  };

  const createMocks = (options?: {
    author?: unknown;
    posts?: unknown[];
    postsTotal?: number;
    itineraries?: unknown[];
    itinerariesTotal?: number;
    itineraryById?: Record<string, unknown>;
  }) => {
    const authorValue =
      options && 'author' in options ? options.author : makeAuthorDoc();
    const postRecords = options?.posts ?? [makePostDoc()];
    const postsTotal = options?.postsTotal ?? postRecords.length;
    const itineraryRecords = options?.itineraries ?? [makeItineraryDoc()];
    const itinerariesTotal = options?.itinerariesTotal ?? itineraryRecords.length;

    const postsChain = buildFindChain(postRecords);
    const itinerariesChain = buildFindChain(itineraryRecords);

    const mockUsers = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(authorValue),
          }),
        }),
      }),
    };

    const mockPosts = {
      find: jest.fn().mockReturnValue(postsChain),
      countDocuments: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(postsTotal),
      }),
    };

    const mockItineraries = {
      find: jest.fn().mockReturnValue(itinerariesChain),
      countDocuments: jest.fn().mockReturnValue({
        exec: jest.fn().mockResolvedValue(itinerariesTotal),
      }),
      findOne: jest.fn().mockImplementation((filter: { _id: Types.ObjectId }) => ({
        exec: jest
          .fn()
          .mockResolvedValue(
            options?.itineraryById?.[String(filter._id)] ?? null,
          ),
      })),
    };

    const service = new BlogService(
      {} as any,
      mockPosts as any,
      undefined,
      undefined,
      mockUsers as any,
      mockItineraries as any,
    );

    return {
      service,
      mockUsers,
      mockPosts,
      mockItineraries,
      postsChain,
      itinerariesChain,
    };
  };

  it('returns public author info, published posts, and public itineraries while excluding private account and itinerary fields', async () => {
    const { service, mockUsers, mockPosts, mockItineraries } = createMocks();

    const profile = await service.getAuthorProfile(authorId, {});

    expect(profile.author).toEqual({
      id: authorId,
      name: 'Ritaj Traveler',
      joinedAt,
    });

    // Ensure no private account fields are leaked
    const authorKeys = Object.keys(profile.author);
    expect(authorKeys).toEqual(['id', 'name', 'joinedAt']);
    expect((profile.author as any).email).toBeUndefined();
    expect((profile.author as any).phoneNumber).toBeUndefined();
    expect((profile.author as any).passwordHash).toBeUndefined();
    expect((profile.author as any).role).toBeUndefined();
    expect((profile.author as any).status).toBeUndefined();

    // Ensure backend visibility filters were applied
    expect(mockUsers.findOne).toHaveBeenCalledWith({
      _id: new Types.ObjectId(authorId),
      status: { $ne: AccountStatus.Deactivated },
    });
    expect(mockPosts.find).toHaveBeenCalledWith({
      authorId,
      status: BlogPostStatus.Published,
      deletedAt: null,
      isHidden: { $ne: true },
    });
    expect(mockItineraries.find).toHaveBeenCalledWith({
      ownerId: new Types.ObjectId(authorId),
      visibility: 'Public',
      isHidden: { $ne: true },
    });

    // Ensure published posts are returned
    expect(profile.posts.items).toHaveLength(1);
    expect(profile.posts.items[0]).toMatchObject({
      id: postId,
      title: 'Exploring Cairo',
      status: BlogPostStatus.Published,
      authorId,
      authorName: 'Ritaj Traveler',
    });

    // Ensure only public itinerary summary fields are returned (no days/bookingLinks/budgetEntries/transportCosts/ownerId)
    expect(profile.itineraries.items).toHaveLength(1);
    expect(profile.itineraries.items[0]).toEqual({
      id: publicItineraryId,
      title: '7 Days in Egypt',
      countries: ['EG'],
      startDate: new Date('2026-06-01T00:00:00.000Z'),
      numberOfDays: 1,
      visibility: 'Public',
      createdAt: new Date('2026-04-01T09:00:00.000Z'),
      updatedAt: new Date('2026-04-02T09:00:00.000Z'),
    });
    expect((profile.itineraries.items[0] as any).days).toBeUndefined();
    expect((profile.itineraries.items[0] as any).transportCosts).toBeUndefined();
    expect((profile.itineraries.items[0] as any).ownerId).toBeUndefined();
  });

  it('masks private attached itinerary references inside published posts', async () => {
    const postWithPrivateItinerary = makePostDoc({
      itineraryId: privateItineraryId,
    });
    const postWithPublicItinerary = makePostDoc({
      _id: new Types.ObjectId('65f1a2b3c4d5e6f7a8b9c0d5'),
      title: 'Public Itinerary Post',
      itineraryId: publicItineraryId,
    });

    const { service } = createMocks({
      posts: [postWithPrivateItinerary, postWithPublicItinerary],
      itineraryById: {
        [privateItineraryId]: makeItineraryDoc({
          _id: new Types.ObjectId(privateItineraryId),
          visibility: 'Private',
        }),
        [publicItineraryId]: makeItineraryDoc({
          _id: new Types.ObjectId(publicItineraryId),
          visibility: 'Public',
        }),
      },
    });

    const profile = await service.getAuthorProfile(authorId);

    expect(profile.posts.items[0].itineraryId).toBeNull();
    expect(profile.posts.items[0].itinerary).toBeNull();

    expect(profile.posts.items[1].itineraryId).toBe(publicItineraryId);
    expect(profile.posts.items[1].itinerary).toMatchObject({
      id: publicItineraryId,
      visibility: 'Public',
    });
  });

  it('handles authors with no published posts or public itineraries gracefully', async () => {
    const { service } = createMocks({
      posts: [],
      postsTotal: 0,
      itineraries: [],
      itinerariesTotal: 0,
    });

    const profile = await service.getAuthorProfile(authorId);

    expect(profile.author.name).toBe('Ritaj Traveler');
    expect(profile.posts).toEqual({
      items: [],
      pagination: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
    expect(profile.itineraries).toEqual({
      items: [],
      pagination: {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPreviousPage: false,
      },
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });

  it('supports shared and independent pagination for lists exceeding 10 records', async () => {
    const { service, postsChain, itinerariesChain } = createMocks({
      posts: Array.from({ length: 10 }, (_, idx) =>
        makePostDoc({
          _id: new Types.ObjectId(),
          title: `Post ${idx + 1}`,
        }),
      ),
      postsTotal: 25,
      itineraries: Array.from({ length: 5 }, (_, idx) =>
        makeItineraryDoc({
          _id: new Types.ObjectId(),
          title: `Trip ${idx + 1}`,
        }),
      ),
      itinerariesTotal: 15,
    });

    const profile = await service.getAuthorProfile(authorId, {
      postsPage: 2,
      postsLimit: 10,
      itinerariesPage: 3,
      itinerariesLimit: 5,
    });

    expect(postsChain.skip).toHaveBeenCalledWith(10);
    expect(postsChain.limit).toHaveBeenCalledWith(10);
    expect(profile.posts.pagination).toEqual({
      page: 2,
      limit: 10,
      total: 25,
      totalPages: 3,
      hasNextPage: true,
      hasPreviousPage: true,
    });

    expect(itinerariesChain.skip).toHaveBeenCalledWith(10);
    expect(itinerariesChain.limit).toHaveBeenCalledWith(5);
    expect(profile.itineraries.pagination).toEqual({
      page: 3,
      limit: 5,
      total: 15,
      totalPages: 3,
      hasNextPage: false,
      hasPreviousPage: true,
    });
  });

  it('rejects malformed author IDs with NotFoundException', async () => {
    const { service } = createMocks();
    await expect(
      service.getAuthorProfile('not-a-valid-object-id'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects missing authors with NotFoundException', async () => {
    const { service } = createMocks({ author: null });
    await expect(service.getAuthorProfile(authorId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects deactivated authors with NotFoundException', async () => {
    const { service } = createMocks({
      author: makeAuthorDoc({ status: AccountStatus.Deactivated }),
    });
    await expect(service.getAuthorProfile(authorId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('throws ServiceUnavailableException when database models are not configured', async () => {
    const unconfiguredService = new BlogService({} as any);
    await expect(
      unconfiguredService.getAuthorProfile(authorId),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  describe('BlogAuthorsController', () => {
    it('is publicly accessible with no role restrictions', () => {
      const reflector = new Reflector();
      const roles = reflector.get<UserRole[]>(
        REQUIRED_ROLES_METADATA,
        BlogAuthorsController.prototype.getAuthorProfile,
      );
      expect(roles).toBeUndefined();
    });

    it('forwards author ID and pagination query to BlogService.getAuthorProfile', async () => {
      const expected = { author: { id: authorId, name: 'Ritaj Traveler', joinedAt } };
      const mockBlogService = {
        getAuthorProfile: jest.fn().mockResolvedValue(expected),
      };
      const controller = new BlogAuthorsController(mockBlogService as any);
      const query = { postsPage: 2, postsLimit: 10 };

      const response = await controller.getAuthorProfile(authorId, query);

      expect(response).toEqual(expected);
      expect(mockBlogService.getAuthorProfile).toHaveBeenCalledWith(
        authorId,
        query,
      );
    });
  });
});
