import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { UserProfileController } from '../src/modules/users/user-profile.controller';
import { UserProfileService } from '../src/modules/users/user-profile.service';

describe('User profile endpoints (e2e)', () => {
  let app: INestApplication<App>;
  let profiles: Record<string, jest.Mock>;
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
    const moduleFixture = await Test.createTestingModule({
      controllers: [UserProfileController],
      providers: [
        { provide: UserProfileService, useValue: profiles },
        {
          provide: AuthSessionService,
          useValue: { authenticateAccessToken: jest.fn().mockResolvedValue({ id: 'user-1' }) },
        },
        {
          provide: AccessTokenGuard,
          useFactory: (authSessions: AuthSessionService) => new AccessTokenGuard(authSessions),
          inject: [AuthSessionService],
        },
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
      .send({ name: 'Amina Updated', phoneNumber: 'bad-number', preferredCurrency: 'JPY' })
      .expect(400);

    expect(response.body.message).toEqual(expect.arrayContaining([
      expect.stringContaining('phoneNumber'),
      expect.stringContaining('preferredCurrency'),
    ]));
    expect(profiles.updateCurrentProfile).not.toHaveBeenCalled();
  });

  afterEach(async () => app.close());
});
