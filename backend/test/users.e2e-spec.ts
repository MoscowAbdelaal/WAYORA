import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { AccountDeactivationService } from '../src/modules/users/account-deactivation.service';
import { UserProfileController } from '../src/modules/users/user-profile.controller';
import { UserProfileService } from '../src/modules/users/user-profile.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { REQUIRED_ROLES_METADATA } from '../src/modules/authorization/roles.decorator';

describe('User profile endpoints (e2e)', () => {
  let app: INestApplication<App>;
  let profiles: Record<string, jest.Mock>;
  let deactivation: Record<string, jest.Mock>;
  let authSessions: Record<string, jest.Mock>;
  const profile = {
    id: 'user-1',
    name: 'Amina Hassan',
    email: 'amina@example.com',
    phoneNumber: '+201012345678',
    preferredCurrency: 'EGP',
    role: 'Registered User',
  };

  beforeEach(async () => {
    profiles = {
      getCurrentProfile: jest.fn().mockResolvedValue(profile),
      updateCurrentProfile: jest.fn().mockResolvedValue(profile),
    };
    deactivation = {
      deactivate: jest.fn().mockResolvedValue({ message: 'Account deactivated successfully' }),
    };
    authSessions = {
      authenticateAccessToken: jest.fn().mockResolvedValue({ id: 'user-1', role: UserRole.RegisteredUser }),
      getClearCookieOptions: jest.fn(() => ({
        httpOnly: true,
        secure: false,
        sameSite: 'strict',
        path: '/api',
      })),
    };
    const moduleFixture = await Test.createTestingModule({
      controllers: [UserProfileController],
      providers: [
        { provide: UserProfileService, useValue: profiles },
        { provide: AccountDeactivationService, useValue: deactivation },
        {
          provide: AuthSessionService,
          useValue: authSessions,
        },
        {
          provide: AccessTokenGuard,
          useFactory: (authSessions: AuthSessionService, reflector: Reflector) =>
            new AccessTokenGuard(authSessions, reflector),
          inject: [AuthSessionService, Reflector],
        },
        RoleGuard,
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  it('requires authentication and retrieves only the authenticated profile', async () => {
    await request(app.getHttpServer()).get('/api/users/me').expect(401);
    const response = await request(app.getHttpServer())
      .get('/api/users/me')
      .set('Cookie', 'access_token=access.jwt.token')
      .expect(200);

    expect(response.body).toEqual(profile);
    expect(profiles.getCurrentProfile).toHaveBeenCalledWith('user-1');
    expect(JSON.stringify(response.body)).not.toMatch(/passwordHash|status|failedLoginAttempts/);
  });

  it('updates the authenticated profile and rejects protected fields', async () => {
    await request(app.getHttpServer())
      .patch('/api/users/me')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ name: 'Amina Updated', phoneNumber: '+201055512345', preferredCurrency: 'USD' })
      .expect(200);
    expect(profiles.updateCurrentProfile).toHaveBeenCalledWith('user-1', expect.objectContaining({
      name: 'Amina Updated',
      phoneNumber: '+201055512345',
      preferredCurrency: 'USD',
    }));

    await request(app.getHttpServer())
      .patch('/api/users/me')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ name: 'Amina Updated', role: 'Administrator' })
      .expect(400);
    await request(app.getHttpServer())
      .patch('/api/users/me')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ name: 'Amina Updated', userId: 'other-user' })
      .expect(400);
    expect(profiles.updateCurrentProfile).toHaveBeenCalledTimes(1);
  });

  it('rejects the whole profile update when any field is invalid', async () => {
    const response = await request(app.getHttpServer())
      .patch('/api/users/me')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ name: 'Amina Updated', phoneNumber: 'bad-number', preferredCurrency: 'JP1' })
      .expect(400);

    expect(response.body.message).toEqual(expect.arrayContaining([
      expect.stringContaining('phoneNumber'),
      expect.stringContaining('preferredCurrency'),
    ]));
    expect(profiles.updateCurrentProfile).not.toHaveBeenCalled();
  });

  it('requires confirmation and an authenticated session to deactivate the account', async () => {
    await request(app.getHttpServer())
      .delete('/api/users/me')
      .send({ confirmDeactivation: true })
      .expect(401);

    await request(app.getHttpServer())
      .delete('/api/users/me')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ confirmDeactivation: false })
      .expect(400);
    expect(deactivation.deactivate).not.toHaveBeenCalled();

    const response = await request(app.getHttpServer())
      .delete('/api/users/me')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ confirmDeactivation: true })
      .expect(200);
    expect(deactivation.deactivate).toHaveBeenCalledWith('user-1', {
      confirmDeactivation: true,
    });
    expect(response.body).toEqual({ message: 'Account deactivated successfully' });
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^access_token=;/),
        expect.stringMatching(/^refresh_token=;/),
      ]),
    );
  });

  it('rejects non-registered roles before DTO validation or deactivation logic', async () => {
    expect(Reflect.getMetadata(GUARDS_METADATA, UserProfileController.prototype.deactivateAccount))
      .toEqual([AccessTokenGuard, RoleGuard]);
    expect(Reflect.getMetadata(REQUIRED_ROLES_METADATA, UserProfileController.prototype.deactivateAccount))
      .toEqual([UserRole.RegisteredUser]);
    authSessions.authenticateAccessToken.mockImplementation(async () => ({ id: 'moderator-1', role: UserRole.HotelModerator }));
    const response = await request(app.getHttpServer())
      .delete('/api/users/me')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ confirmDeactivation: true });
    expect(response.status).toBe(403);
    expect(deactivation.deactivate).not.toHaveBeenCalled();
  });

  it('rejects a request that tries to choose another account to deactivate', async () => {
    await request(app.getHttpServer())
      .delete('/api/users/me')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ confirmDeactivation: true, userId: 'other-user' })
      .expect(400);
    expect(deactivation.deactivate).not.toHaveBeenCalled();
  });

  afterEach(async () => app.close());
});
