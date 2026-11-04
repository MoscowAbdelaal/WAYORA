import { INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AdminProviderStatusController } from '../src/modules/admin/admin-provider-status.controller';
import { AdminProviderStatusService } from '../src/modules/admin/admin-provider-status.service';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { ProviderStatus, ProviderType } from '../src/common/provider-status';

describe('Admin provider status controls (e2e)', () => {
  let app: INestApplication<App>;
  let authSessions: { authenticateAccessToken: jest.Mock };
  let providers: { deactivate: jest.Mock; reactivate: jest.Mock };
  const id = '6712f8a64ed426807929a123';

  beforeEach(async () => {
    authSessions = {
      authenticateAccessToken: jest.fn(async (token: string) => ({
        id: `${token}-id`,
        name: 'Test User',
        email: 'test@example.com',
        role: token === 'administrator' ? UserRole.Administrator : UserRole.RegisteredUser,
        mustChangePassword: false,
      })),
    };
    providers = {
      deactivate: jest.fn(async (type: ProviderType, providerId: string, _actorId: string) => ({
        id: providerId,
        providerType: type,
        status: ProviderStatus.Deactivated,
      })),
      reactivate: jest.fn(async (type: ProviderType, providerId: string, _actorId: string) => ({
        id: providerId,
        providerType: type,
        status: ProviderStatus.Active,
      })),
    };
    const fixture = await Test.createTestingModule({
      controllers: [AdminProviderStatusController],
      providers: [
        { provide: AuthSessionService, useValue: authSessions },
        { provide: AdminProviderStatusService, useValue: providers },
        AccessTokenGuard,
        RoleGuard,
        Reflector,
      ],
    }).compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  it('requires an administrator and rejects unknown provider types', async () => {
    await request(app.getHttpServer()).patch(`/api/admin/providers/airline/${id}/deactivate`).expect(401);
    await request(app.getHttpServer())
      .patch(`/api/admin/providers/hotel/${id}/deactivate`)
      .set('Cookie', 'access_token=registered-user')
      .expect(403);
    await request(app.getHttpServer())
      .patch(`/api/admin/providers/unknown/${id}/deactivate`)
      .set('Cookie', 'access_token=administrator')
      .expect(400);
    expect(providers.deactivate).not.toHaveBeenCalled();
  });

  it.each([ProviderType.Airline, ProviderType.Hotel])('lets an administrator deactivate and reactivate a %s', async (type) => {
    await request(app.getHttpServer())
      .patch(`/api/admin/providers/${type}/${id}/deactivate`)
      .set('Cookie', 'access_token=administrator')
      .expect(200, { id, providerType: type, status: ProviderStatus.Deactivated });
    await request(app.getHttpServer())
      .patch(`/api/admin/providers/${type}/${id}/reactivate`)
      .set('Cookie', 'access_token=administrator')
      .expect(200, { id, providerType: type, status: ProviderStatus.Active });
    expect(providers.deactivate).toHaveBeenCalledWith(type, id, 'administrator-id');
    expect(providers.reactivate).toHaveBeenCalledWith(type, id, 'administrator-id');
  });

  afterEach(async () => app.close());
});
