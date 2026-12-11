import {
  INestApplication,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { BlogController } from '../src/modules/blog/blog.controller';
import { BlogService } from '../src/modules/blog/blog.service';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { AuthorizationModule } from '../src/modules/authorization/authorization.module';

describe('Blog post edit retrieval (HTTP)', () => {
  let app: INestApplication<App>;
  const postId = '64b000000000000000000001';
  const post = {
    id: postId,
    title: 'Saved draft',
    body: 'The complete saved body.',
    tags: ['cairo', 'food'],
    status: 'Draft',
    authorId: 'writer-id',
    images: [{ assetId: 'asset-1', url: '/media/asset-1.webp' }],
    createdAt: '2026-12-01T00:00:00.000Z',
    likeCount: 0,
    commentCount: 0,
  };
  const blog = {
    findMineForEdit: jest.fn(async (id: string, author: { id: string }) => {
      if (id !== postId || author.id !== 'writer-id') throw new NotFoundException('Post not found');
      return post;
    }),
  };

  beforeAll(async () => {
    const fixture = await Test.createTestingModule({
      imports: [AuthorizationModule],
      controllers: [BlogController],
      providers: [
        AccessTokenGuard,
        { provide: BlogService, useValue: blog },
        {
          provide: AuthSessionService,
          useValue: {
            authenticateAccessToken: async (token: string) => {
              if (token === 'writer') return { id: 'writer-id', name: 'Writer', email: 'writer@example.com', role: UserRole.RegisteredUser, mustChangePassword: false };
              if (token === 'other') return { id: 'other-id', name: 'Other', email: 'other@example.com', role: UserRole.RegisteredUser, mustChangePassword: false };
              if (token === 'admin') return { id: 'admin-id', name: 'Admin', email: 'admin@example.com', role: UserRole.Administrator, mustChangePassword: false };
              throw new UnauthorizedException();
            },
          },
        },
      ],
    }).compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
  });

  afterAll(async () => app?.close());

  beforeEach(() => blog.findMineForEdit.mockClear());

  it('returns the author’s full draft content to support safe editing', async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/posts/mine/${postId}`)
      .set('Cookie', 'access_token=writer')
      .expect(200);

    expect(response.body).toMatchObject({
      title: 'Saved draft',
      body: 'The complete saved body.',
      tags: ['cairo', 'food'],
      status: 'Draft',
      images: [{ assetId: 'asset-1', url: '/media/asset-1.webp' }],
    });
    expect(blog.findMineForEdit).toHaveBeenCalledWith(postId, expect.objectContaining({ id: 'writer-id' }));
  });

  it('requires authentication and a registered-user role', async () => {
    await request(app.getHttpServer()).get(`/api/posts/mine/${postId}`).expect(401);
    await request(app.getHttpServer()).get(`/api/posts/mine/${postId}`).set('Cookie', 'access_token=admin').expect(403);
    expect(blog.findMineForEdit).not.toHaveBeenCalled();
  });

  it('returns not found for another author’s post without exposing its content', async () => {
    await request(app.getHttpServer())
      .get(`/api/posts/mine/${postId}`)
      .set('Cookie', 'access_token=other')
      .expect(404);
    expect(blog.findMineForEdit).toHaveBeenCalledWith(postId, expect.objectContaining({ id: 'other-id' }));
  });
});
