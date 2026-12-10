import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { MediaEntityType } from '../src/modules/media/media.constants';
import { MediaUploadController } from '../src/modules/media/media-upload.controller';
import { MediaUploadService } from '../src/modules/media/media-upload.service';

describe('Media upload endpoint (e2e)', () => {
  let app: INestApplication<App>;
  let media: { upload: jest.Mock; remove: jest.Mock; read: jest.Mock };
  let authSessions: { authenticateAccessToken: jest.Mock };

  beforeEach(async () => {
    media = {
      uploadForActor: jest.fn().mockResolvedValue({ images: [{ id: 'asset-1', url: 'http://localhost/media/file.png' }] }),
      remove: jest.fn().mockResolvedValue({ message: 'Image removed successfully' }),
      read: jest.fn(),
    };
    authSessions = {
      authenticateAccessToken: jest.fn().mockResolvedValue({
        id: 'user-1',
        name: 'Test User',
        email: 'user@example.com',
        role: 'Registered User',
        mustChangePassword: false,
      }),
    };
    const fixture = await Test.createTestingModule({
      controllers: [MediaUploadController],
      providers: [
        { provide: MediaUploadService, useValue: media },
        { provide: AuthSessionService, useValue: authSessions },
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

  it('requires authentication and passes the verified identity and entity association to the service', async () => {
    const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    await request(app.getHttpServer())
      .post('/api/media/hotel/hotel-1')
      .attach('files', image, { filename: 'hotel.png', contentType: 'image/png' })
      .expect(401);

    authSessions.authenticateAccessToken.mockResolvedValueOnce({
      id: 'user-1', name: 'Test User', email: 'user@example.com',
      role: 'Hotel Moderator', assignedProviderId: 'hotel-1', mustChangePassword: false,
    });
    const response = await request(app.getHttpServer())
      .post('/api/media/hotel/hotel-1')
      .set('Cookie', 'access_token=valid.jwt.token')
      .attach('files', image, { filename: 'hotel.png', contentType: 'image/png' })
      .expect(201);

    expect(response.body.images[0].url).toBe('http://localhost/media/file.png');
    expect(media.uploadForActor).toHaveBeenCalledWith(
      MediaEntityType.Hotel,
      'hotel-1',
      expect.objectContaining({ role: 'Hotel Moderator', assignedProviderId: 'hotel-1' }),
      expect.arrayContaining([expect.objectContaining({ mimetype: 'image/png' })]),
    );
  });

  it('returns a clear 413 error when a multipart image exceeds 5 MB', async () => {
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1, 0x41);
    const response = await request(app.getHttpServer())
      .post('/api/media/hotel/hotel-1')
      .set('Cookie', 'access_token=valid.jwt.token')
      .attach('files', oversized, { filename: 'large.png', contentType: 'image/png' })
      .expect(413);

    expect(response.body.message).toEqual(['Each image must be 5 MB or smaller']);
    expect(media.uploadForActor).not.toHaveBeenCalled();
  });

  it('rejects multipart requests containing more than five files', async () => {
    const image = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const upload = request(app.getHttpServer())
      .post('/api/media/hotel/hotel-1')
      .set('Cookie', 'access_token=valid.jwt.token');
    for (let index = 0; index < 6; index += 1) {
      upload.attach('files', image, { filename: `photo-${index}.png`, contentType: 'image/png' });
    }
    const response = await upload.expect(400);

    expect(response.body.message).toEqual([
      'Upload no more than five image files at a time using the files field',
    ]);
    expect(media.uploadForActor).not.toHaveBeenCalled();
  });

  afterEach(async () => app.close());
});
