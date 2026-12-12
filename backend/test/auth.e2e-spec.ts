import { BadRequestException, INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Reflector } from '@nestjs/core';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthService } from '../src/modules/auth/auth.service';
import { UserRole } from '../src/modules/auth/schemas/user.schema';

describe('Authentication endpoints (e2e)', () => {
  let app: INestApplication<App>;
  let sessions: Record<string, jest.Mock>;
  let authService: { register: jest.Mock; verifyEmail: jest.Mock };
  const user = {
    id: 'user-1',
    name: 'Amina Hassan',
    email: 'amina@example.com',
    role: UserRole.RegisteredUser,
    mustChangePassword: false,
  };

  beforeEach(async () => {
    authService = {
      register: jest.fn(),
      verifyEmail: jest.fn().mockResolvedValue({ message: 'Email address verified successfully' }),
    };
    sessions = {
      login: jest.fn().mockResolvedValue({
        user,
        accessToken: 'access.jwt.token',
        refreshToken: 'refresh.jwt.token',
        accessTokenTtlSeconds: 900,
        refreshTokenTtlSeconds: 604800,
      }),
      refresh: jest.fn().mockResolvedValue({
        user,
        accessToken: 'rotated.access.jwt',
        refreshToken: 'rotated.refresh.jwt',
        accessTokenTtlSeconds: 900,
        refreshTokenTtlSeconds: 600,
      }),
      logout: jest.fn().mockResolvedValue({ message: 'Logged out successfully' }),
      changePassword: jest.fn().mockResolvedValue({
        message: 'Password changed successfully. Please log in again.',
      }),
      authenticateAccessToken: jest.fn().mockResolvedValue(user),
      getCookieOptions: jest.fn((maxAge) => ({
        httpOnly: true,
        secure: false,
        sameSite: 'strict',
        path: '/api',
        maxAge: maxAge * 1000,
      })),
      getClearCookieOptions: jest.fn(() => ({
        httpOnly: true,
        secure: false,
        sameSite: 'strict',
        path: '/api',
      })),
    };

    const moduleFixture = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: AuthSessionService, useValue: sessions },
        {
          provide: AccessTokenGuard,
          useFactory: (authSessions: AuthSessionService, reflector: Reflector) =>
            new AccessTokenGuard(authSessions, reflector),
          inject: [AuthSessionService, Reflector],
        },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true, exceptionFactory: validationExceptionFactory }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  it('validates login input before calling the authentication service', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'invalid-email', password: 'short' })
      .expect(400);
    expect(response.body.error).toEqual(expect.arrayContaining([
      expect.objectContaining({ field: 'email' }),
      expect.objectContaining({ field: 'password' }),
    ]));
    expect(sessions.login).not.toHaveBeenCalled();
  });

  it('accepts a public verification link and forwards its token to the service', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/auth/verify-email')
      .query({ token: 'single-use-verification-token' })
      .expect(200);

    expect(response.body).toEqual({ message: 'Email address verified successfully' });
    expect(authService.verifyEmail).toHaveBeenCalledWith('single-use-verification-token');
  });

  it('returns a safe client error for an unusable verification link', async () => {
    authService.verifyEmail.mockRejectedValueOnce(new BadRequestException('Invalid or expired verification link'));
    const response = await request(app.getHttpServer())
      .get('/api/auth/verify-email')
      .query({ token: 'single-use-verification-token' })
      .expect(400);

    expect(response.body.message).toBe('Invalid or expired verification link');
    expect(JSON.stringify(response.body)).not.toContain('single-use-verification-token');
    expect(response.body.path).toBe('/api/auth/verify-email?token=%5BREDACTED%5D');
  });

  it('returns only the user profile and sets httpOnly access and refresh cookies', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Travel2026' })
      .expect(200);

    expect(response.body).toEqual(user);
    expect(JSON.stringify(response.body)).not.toMatch(/accessToken|refreshToken|passwordHash|refreshTokenHash/i);
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([
        expect.stringContaining('access_token=access.jwt.token'),
        expect.stringContaining('refresh_token=refresh.jwt.token'),
        expect.stringContaining('HttpOnly'),
        expect.stringContaining('SameSite=Strict'),
      ]),
    );
  });

  it('echoes a validated return route after successful login', async () => {
    sessions.login.mockResolvedValueOnce({
      user,
      returnTo: '/posts/new?draft=1',
      accessToken: 'access.jwt.token',
      refreshToken: 'refresh.jwt.token',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604800,
    });
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Travel2026', returnTo: '/posts/new?draft=1' })
      .expect(200);

    expect(response.body).toEqual({ ...user, returnTo: '/posts/new?draft=1' });
    expect(sessions.login).toHaveBeenCalledWith({
      email: user.email,
      password: 'Travel2026',
      returnTo: '/posts/new?draft=1',
    });
  });

  it('rejects external return destinations before calling the authentication service', async () => {
    sessions.login.mockRejectedValueOnce(new BadRequestException({
      message: ['returnTo must be an allowed application route'],
      errors: [{ field: 'returnTo', messages: ['returnTo must be an allowed application route'] }],
    }));
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: user.email, password: 'Travel2026', returnTo: 'https://evil.example/phish' })
      .expect(400);

    expect(response.body.error).toEqual([{ field: 'returnTo', messages: ['returnTo must be an allowed application route'] }]);
    expect(sessions.login).toHaveBeenCalled();
  });

  it('does not execute a protected action when login fails', async () => {
    sessions.login.mockRejectedValueOnce(new UnauthorizedException('Invalid email or password'));
    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: user.email, password: 'WrongPass1', returnTo: '/flight-bookings/hold' })
      .expect(401);

    expect(sessions.login).toHaveBeenCalledWith({
      email: user.email,
      password: 'WrongPass1',
      returnTo: '/flight-bookings/hold',
    });
  });

  it('requires an access cookie on /auth/me and returns the permitted profile', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
    const response = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', 'access_token=access.jwt.token')
      .expect(200);
    expect(response.body).toEqual(user);
  });

  it('restores temporary-password sessions through /auth/me while limiting them to password change', async () => {
    const temporaryPasswordUser = { ...user, mustChangePassword: true };
    sessions.authenticateAccessToken.mockResolvedValueOnce(temporaryPasswordUser);
    const identity = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', 'access_token=temporary.jwt.token')
      .expect(200);
    expect(identity.body).toEqual(temporaryPasswordUser);

    sessions.authenticateAccessToken.mockResolvedValueOnce({
      ...user,
      mustChangePassword: true,
    });
    await request(app.getHttpServer())
      .patch('/api/auth/change-password')
      .set('Cookie', 'access_token=temporary.jwt.token')
      .send({ currentPassword: 'TempPass2026', newPassword: 'NewPass2027' })
      .expect(200);
    expect(sessions.changePassword).toHaveBeenCalledWith('user-1', {
      currentPassword: 'TempPass2026',
      newPassword: 'NewPass2027',
    });
  });

  it('requires authentication to change a password and clears cookies after success', async () => {
    await request(app.getHttpServer())
      .patch('/api/auth/change-password')
      .send({ currentPassword: 'Travel2026', newPassword: 'NewTravel2027' })
      .expect(401);

    const response = await request(app.getHttpServer())
      .patch('/api/auth/change-password')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ currentPassword: 'Travel2026', newPassword: 'NewTravel2027' })
      .expect(200);
    expect(sessions.changePassword).toHaveBeenCalledWith('user-1', {
      currentPassword: 'Travel2026',
      newPassword: 'NewTravel2027',
    });
    expect(response.body).toEqual({
      message: 'Password changed successfully. Please log in again.',
    });
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^access_token=;/),
        expect.stringMatching(/^refresh_token=;/),
      ]),
    );
  });

  it('rejects invalid new passwords and attempts to select another account', async () => {
    await request(app.getHttpServer())
      .patch('/api/auth/change-password')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ currentPassword: 'Travel2026', newPassword: '12345678' })
      .expect(400);
    await request(app.getHttpServer())
      .patch('/api/auth/change-password')
      .set('Cookie', 'access_token=access.jwt.token')
      .send({ currentPassword: 'Travel2026', newPassword: 'NewTravel2027', userId: 'other-user' })
      .expect(400);
    expect(sessions.changePassword).not.toHaveBeenCalled();
  });

  it('rotates refresh cookies and clears both cookies on logout', async () => {
    const refreshed = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', 'refresh_token=refresh.jwt.token')
      .expect(200);
    expect(refreshed.body).toEqual(user);
    expect(sessions.refresh).toHaveBeenCalledWith('refresh.jwt.token');
    expect(refreshed.headers['set-cookie']).toEqual(
      expect.arrayContaining([
        expect.stringContaining('rotated.access.jwt'),
        expect.stringContaining('rotated.refresh.jwt'),
      ]),
    );

    const loggedOut = await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', 'refresh_token=refresh.jwt.token')
      .expect(200);
    expect(loggedOut.body).toEqual({ message: 'Logged out successfully' });
    expect(sessions.logout).toHaveBeenCalledWith('refresh.jwt.token');
    expect(loggedOut.headers['set-cookie']).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^access_token=;/),
        expect.stringMatching(/^refresh_token=;/),
      ]),
    );
  });

  afterEach(async () => {
    await app.close();
  });
});
