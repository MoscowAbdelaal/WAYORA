import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AdminPasswordResetController } from '../src/modules/admin/admin-password-reset.controller';
import { AdminPasswordResetService } from '../src/modules/admin/admin-password-reset.service';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';

describe('Admin password reset (e2e)', () => {
  let app: INestApplication<App>;
  let authSessions: { authenticateAccessToken: jest.Mock };
  let passwordResets: { resetPassword: jest.Mock };

  beforeEach(async () => {
    authSessions = {
      authenticateAccessToken: jest.fn(async (token: string) => ({
        id: `${token}-id`,
        name: 'Test User',
        email: 'test@example.com',
        role: roleForToken(token),
        mustChangePassword: false,
      })),
    };
    passwordResets = {
      resetPassword: jest.fn().mockResolvedValue({
        message: 'Temporary password set. The account holder must change it after logging in.',
      }),
    };
    const fixture = await Test.createTestingModule({
      controllers: [AdminPasswordResetController],
      providers: [
        { provide: AuthSessionService, useValue: authSessions },
        { provide: AdminPasswordResetService, useValue: passwordResets },
        AccessTokenGuard,
        RoleGuard,
        Reflector,
      ],
    }).compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  it('requires an authenticated administrator', async () => {
    await request(app.getHttpServer())
      .post('/api/admin/users/6712f8a64ed426807929a123/reset-password')
      .send({ temporaryPassword: 'TempPass2026' })
      .expect(401);
    for (const token of ['registered-user', 'hotel-moderator', 'airline-moderator']) {
      await request(app.getHttpServer())
        .post('/api/admin/users/6712f8a64ed426807929a123/reset-password')
        .set('Cookie', `access_token=${token}`)
        .send({ temporaryPassword: 'TempPass2026' })
        .expect(403);
    }
    expect(passwordResets.resetPassword).not.toHaveBeenCalled();
  });

  it('allows an administrator and returns no temporary password or hash', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/admin/users/6712f8a64ed426807929a123/reset-password')
      .set('Cookie', 'access_token=administrator')
      .send({ temporaryPassword: 'TempPass2026' })
      .expect(200);

    expect(passwordResets.resetPassword).toHaveBeenCalledWith(
      '6712f8a64ed426807929a123',
      expect.objectContaining({ temporaryPassword: 'TempPass2026' }),
    );
    expect(response.body).toEqual({
      message: 'Temporary password set. The account holder must change it after logging in.',
    });
    expect(JSON.stringify(response.body)).not.toMatch(/TempPass2026|passwordHash|scrypt/i);
  });

  it('validates the temporary password without calling the service', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/admin/users/6712f8a64ed426807929a123/reset-password')
      .set('Cookie', 'access_token=administrator')
      .send({ temporaryPassword: '12345678' })
      .expect(400);

    expect(response.body.message).toEqual(expect.arrayContaining([
      expect.stringContaining('temporaryPassword'),
    ]));
    expect(passwordResets.resetPassword).not.toHaveBeenCalled();
  });

  afterEach(async () => app.close());
});

function roleForToken(token: string): UserRole {
  switch (token) {
    case 'administrator':
      return UserRole.Administrator;
    case 'hotel-moderator':
      return UserRole.HotelModerator;
    case 'airline-moderator':
      return UserRole.AirlineModerator;
    default:
      return UserRole.RegisteredUser;
  }
}
