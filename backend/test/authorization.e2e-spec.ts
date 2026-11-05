import { Controller, Get, INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { Authorize } from '../src/modules/authorization/authorize.decorator';
import { RoleGuard } from '../src/modules/authorization/role.guard';

@Controller('authorization-test')
class AuthorizationTestController {
  @Get('admin')
  @Authorize(UserRole.Administrator)
  adminRoute() {
    return { allowed: true };
  }
}

describe('Authorization guards (e2e)', () => {
  let app: INestApplication<App>;
  let authSessions: { authenticateAccessToken: jest.Mock };

  beforeEach(async () => {
    authSessions = {
      authenticateAccessToken: jest.fn(async (token: string) => ({
        id: token === 'admin-token' ? 'admin-1' : 'user-1',
        name: 'Test User',
        email: 'test@example.com',
        role: token === 'admin-token' ? UserRole.Administrator : UserRole.RegisteredUser,
      })),
    };
    const fixture = await Test.createTestingModule({
      controllers: [AuthorizationTestController],
      providers: [
        { provide: AuthSessionService, useValue: authSessions },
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

  it('requires authentication before evaluating roles', async () => {
    await request(app.getHttpServer()).get('/api/authorization-test/admin').expect(401);
    expect(authSessions.authenticateAccessToken).not.toHaveBeenCalled();
  });

  it('rejects an authenticated user without the required role', async () => {
    await request(app.getHttpServer())
      .get('/api/authorization-test/admin')
      .set('Cookie', 'access_token=user-token')
      .expect(403);
    expect(authSessions.authenticateAccessToken).toHaveBeenCalledWith('user-token');
  });

  it('allows the required role', async () => {
    await request(app.getHttpServer())
      .get('/api/authorization-test/admin')
      .set('Cookie', 'access_token=admin-token')
      .expect(200, { allowed: true });
  });

  afterEach(async () => app.close());
});
