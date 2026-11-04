import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AdminModeratorsController } from '../src/modules/admin/admin-moderators.controller';
import { AdminModeratorsService } from '../src/modules/admin/admin-moderators.service';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';

describe('Admin moderator creation (e2e)', () => {
  let app: INestApplication<App>;
  let authSessions: { authenticateAccessToken: jest.Mock };
  let moderators: { createModerator: jest.Mock };

  const requestBody = {
    name: 'Amina Hassan',
    email: 'Amina.Moderator@example.com',
    role: UserRole.AirlineModerator,
    providerId: '6712f8a64ed426807929a456',
    temporaryPassword: 'TempPass2026',
  };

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
    moderators = {
      createModerator: jest.fn(async (input) => ({
        id: '6712f8a64ed426807929a123',
        name: input.name.trim(),
        email: input.email,
        role: input.role,
        status: 'Active',
        assignedProviderId: input.providerId,
        mustChangePassword: true,
      })),
    };
    const fixture = await Test.createTestingModule({
      controllers: [AdminModeratorsController],
      providers: [
        { provide: AuthSessionService, useValue: authSessions },
        { provide: AdminModeratorsService, useValue: moderators },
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

  it('allows an authenticated administrator to create either moderator type', async () => {
    for (const role of [UserRole.AirlineModerator, UserRole.HotelModerator]) {
      const response = await request(app.getHttpServer())
        .post('/api/admin/moderators')
        .set('Cookie', 'access_token=administrator')
        .send({ ...requestBody, role })
        .expect(201);

      expect(response.body).toEqual(expect.objectContaining({
        role,
        assignedProviderId: requestBody.providerId,
        mustChangePassword: true,
      }));
      expect(JSON.stringify(response.body)).not.toMatch(/TempPass2026|passwordHash|scrypt/i);
    }
    expect(moderators.createModerator).toHaveBeenCalledTimes(2);
    expect(moderators.createModerator).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ email: 'amina.moderator@example.com' }),
    );
  });

  it('rejects guests and every non-administrator role', async () => {
    await request(app.getHttpServer())
      .post('/api/admin/moderators')
      .send(requestBody)
      .expect(401);

    for (const token of ['registered-user', 'hotel-moderator', 'airline-moderator']) {
      await request(app.getHttpServer())
        .post('/api/admin/moderators')
        .set('Cookie', `access_token=${token}`)
        .send(requestBody)
        .expect(403);
    }
    expect(moderators.createModerator).not.toHaveBeenCalled();
  });

  it.each([
    ['missing fields', {}],
    ['invalid email', { ...requestBody, email: 'not-an-email' }],
    ['invalid role', { ...requestBody, role: UserRole.RegisteredUser }],
    ['invalid provider ID', { ...requestBody, providerId: 'invalid' }],
    ['weak temporary password', { ...requestBody, temporaryPassword: '12345678' }],
    ['both provider associations', { ...requestBody, hotelId: requestBody.providerId }],
  ])('returns field-level validation errors for %s', async (_label, body) => {
    const response = await request(app.getHttpServer())
      .post('/api/admin/moderators')
      .set('Cookie', 'access_token=administrator')
      .send(body)
      .expect(400);

    expect(response.body.message.length).toBeGreaterThan(0);
    expect(moderators.createModerator).not.toHaveBeenCalled();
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
