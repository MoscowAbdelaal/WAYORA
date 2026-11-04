import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { NotificationController } from '../src/modules/notifications/notification.controller';
import { NotificationService } from '../src/modules/notifications/notification.service';

describe('Notification endpoints (e2e)', () => {
  let app: INestApplication<App>;
  let notifications: Record<string, jest.Mock>;
  let sessions: { authenticateAccessToken: jest.Mock };

  beforeEach(async () => {
    notifications = {
      listForUser: jest.fn().mockResolvedValue([{ id: 'notification-1', title: 'Booking confirmed', readAt: null }]),
      getUnreadCount: jest.fn().mockResolvedValue({ count: 1 }),
      markAsRead: jest.fn().mockResolvedValue({ id: 'notification-1', readAt: '2026-11-04T10:00:00.000Z' }),
    };
    sessions = {
      authenticateAccessToken: jest.fn().mockResolvedValue({
        id: 'user-1',
        name: 'Test User',
        email: 'user@example.com',
        role: 'Registered User',
        mustChangePassword: false,
      }),
    };
    const fixture = await Test.createTestingModule({
      controllers: [NotificationController],
      providers: [
        { provide: NotificationService, useValue: notifications },
        { provide: AuthSessionService, useValue: sessions },
        AccessTokenGuard,
        Reflector,
      ],
    }).compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  it('requires authentication and scopes listing and unread count to the authenticated user', async () => {
    await request(app.getHttpServer()).get('/api/notifications').expect(401);
    await request(app.getHttpServer())
      .get('/api/notifications')
      .set('Cookie', 'access_token=valid.jwt.token')
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/notifications/unread-count')
      .set('Cookie', 'access_token=valid.jwt.token')
      .expect(200);
    expect(notifications.listForUser).toHaveBeenCalledWith('user-1');
    expect(notifications.getUnreadCount).toHaveBeenCalledWith('user-1');
  });

  it('passes the authenticated identity when marking a notification as read', async () => {
    await request(app.getHttpServer())
      .patch('/api/notifications/notification-1/read')
      .set('Cookie', 'access_token=valid.jwt.token')
      .expect(200);
    expect(notifications.markAsRead).toHaveBeenCalledWith('notification-1', 'user-1');
  });

  afterEach(async () => app.close());
});
