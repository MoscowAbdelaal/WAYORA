import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { AirlinesController } from '../src/modules/airlines/airlines.controller';
import { AirlinesService } from '../src/modules/airlines/airlines.service';
import { Airline, AirlineSchema } from '../src/modules/airlines/schemas/airline.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService, AuthenticatedUser } from '../src/modules/auth/auth-session.service';
import { User, UserRole, UserSchema } from '../src/modules/auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../src/modules/authorization/resource-access.policy';
import { RoleGuard } from '../src/modules/authorization/role.guard';
import { MediaEntityType } from '../src/modules/media/media.constants';
import { MediaUploadService } from '../src/modules/media/media-upload.service';
import { MediaAsset, MediaAssetSchema } from '../src/modules/media/schemas/media-asset.schema';

jest.setTimeout(120_000);

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0x00]);

describe('Airline profile endpoints (e2e, FLT-01)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let airlines: Model<Airline>;
  let users: Model<User>;
  let assets: Model<MediaAsset>;
  let storageDir: string;
  let app: INestApplication<App>;
  let sessions: Map<string, AuthenticatedUser>;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-airlines-e2e' }).asPromise();
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
    assets = connection.model(MediaAsset.name, MediaAssetSchema) as unknown as Model<MediaAsset>;
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    await Promise.all([airlines.createIndexes(), assets.createIndexes()]);
    storageDir = await mkdtemp(join(tmpdir(), 'wayora-airlines-e2e-'));
    sessions = new Map();
    const config = {
      get: jest.fn((key: string) => (key === 'media.storageDir' ? storageDir : 'http://localhost:4000')),
    };

    const fixture = await Test.createTestingModule({
      controllers: [AirlinesController],
      providers: [
        AirlinesService,
        ResourceAccessPolicy,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        { provide: ConfigService, useValue: config },
        { provide: getModelToken(Airline.name), useValue: airlines },
        { provide: getModelToken(User.name), useValue: users },
        {
          provide: MediaUploadService,
          useFactory: () => new MediaUploadService(config as unknown as ConfigService, assets),
        },
        {
          provide: AuthSessionService,
          useValue: {
            authenticateAccessToken: jest.fn(async (token: string) => {
              const user = sessions.get(token);
              if (!user) throw new UnauthorizedException('Invalid or expired session');
              return user;
            }),
          },
        },
      ],
    }).compile();

    app = fixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    await rm(storageDir, { recursive: true, force: true });
  });

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  /** Creates a persisted account and returns a cookie for a session that resolves to it. */
  async function login(role: UserRole, assignedProviderId?: string): Promise<string> {
    const user = await users.create({
      name: `${role} account`,
      email: `${new Types.ObjectId()}@example.com`,
      passwordHash: 'hash',
      role,
      termsAndPrivacyConsent: true,
      assignedProviderId: assignedProviderId ? new Types.ObjectId(assignedProviderId) : null,
    });
    const token = `token-${user.id}`;
    sessions.set(token, { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false });
    return `access_token=${token}`;
  }

  function createRequest(cookie: string | undefined, fields: Record<string, string>, logo: Buffer | null = PNG) {
    const req = request(app.getHttpServer()).post('/api/airlines');
    if (cookie) req.set('Cookie', cookie);
    for (const [key, value] of Object.entries(fields)) req.field(key, value);
    if (logo) req.attach('files', logo, { filename: 'logo.png', contentType: 'image/png' });
    return req;
  }

  async function createAirline(code: string, name: string) {
    const admin = await login(UserRole.Administrator);
    const response = await createRequest(admin, { name, code }).expect(201);
    return response.body as { id: string; name: string; code: string; logo: { assetId: string; url: string } };
  }

  describe('POST /api/airlines', () => {
    it('lets an administrator create a valid profile with a GEN-08 logo', async () => {
      const admin = await login(UserRole.Administrator);
      const response = await createRequest(admin, { name: '  EgyptAir ', code: 'ms' }).expect(201);

      expect(response.body).toEqual({
        id: expect.any(String),
        name: 'EgyptAir',
        code: 'MS',
        logo: {
          assetId: expect.any(String),
          url: expect.stringMatching(/^http:\/\/localhost:4000\/api\/media\/files\/[0-9a-f-]{36}\.png$/),
        },
      });
      const asset = await assets.findById(response.body.logo.assetId).lean();
      expect(asset).toMatchObject({ entityType: 'airline-logo', entityId: response.body.id, status: 'ready' });
      expect(await readdir(storageDir)).toHaveLength(1);
    });

    it('rejects unauthenticated requests with 401', async () => {
      await createRequest(undefined, { name: 'EgyptAir', code: 'MS' }).expect(401);
      await createRequest('access_token=forged', { name: 'EgyptAir', code: 'MS' }).expect(401);
      expect(await airlines.countDocuments()).toBe(0);
    });

    it.each([UserRole.RegisteredUser, UserRole.AirlineModerator, UserRole.HotelModerator])(
      'rejects creation by a %s with 403',
      async (role) => {
        const cookie = await login(role);
        await createRequest(cookie, { name: 'EgyptAir', code: 'MS' }).expect(403);
        expect(await airlines.countDocuments()).toBe(0);
        expect(await assets.countDocuments()).toBe(0);
      },
    );

    it.each([
      ['missing name', { code: 'MS' }, 'name'],
      ['blank name', { name: '   ', code: 'MS' }, 'name'],
      ['missing code', { name: 'EgyptAir' }, 'code'],
      ['one-character code', { name: 'EgyptAir', code: 'M' }, 'code'],
      ['three-character code', { name: 'EgyptAir', code: 'MSR' }, 'code'],
      ['code with symbols', { name: 'EgyptAir', code: 'M-' }, 'code'],
    ])('rejects %s with 400', async (_case, fields, field) => {
      const admin = await login(UserRole.Administrator);
      const response = await createRequest(admin, fields as Record<string, string>).expect(400);
      expect(JSON.stringify(response.body.message)).toContain(field);
      expect(await airlines.countDocuments()).toBe(0);
      expect(await assets.countDocuments()).toBe(0);
    });

    it('rejects unknown fields such as a client-chosen ID', async () => {
      const admin = await login(UserRole.Administrator);
      await createRequest(admin, { name: 'EgyptAir', code: 'MS', id: new Types.ObjectId().toString() }).expect(400);
    });

    it('requires a logo', async () => {
      const admin = await login(UserRole.Administrator);
      const response = await createRequest(admin, { name: 'EgyptAir', code: 'MS' }, null).expect(400);
      expect(response.body.message).toEqual(['An airline logo image is required']);
    });

    it('enforces GEN-08 image restrictions on the logo', async () => {
      const admin = await login(UserRole.Administrator);
      const notImage = await createRequest(admin, { name: 'EgyptAir', code: 'MS' }, Buffer.from('not an image')).expect(400);
      expect(notImage.body.message).toEqual(['Only valid JPG and PNG image files are accepted']);

      const twoLogos = createRequest(admin, { name: 'EgyptAir', code: 'MS' });
      await twoLogos.attach('files', PNG, { filename: 'second.png', contentType: 'image/png' }).expect(400);

      const oversized = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
      await createRequest(admin, { name: 'EgyptAir', code: 'MS' }, oversized).expect(413);

      expect(await airlines.countDocuments()).toBe(0);
      expect(await assets.countDocuments()).toBe(0);
    });

    it('rejects a duplicate code with 409, case-insensitively', async () => {
      await createAirline('MS', 'EgyptAir');
      const admin = await login(UserRole.Administrator);
      const response = await createRequest(admin, { name: 'Other', code: 'ms' }).expect(409);
      expect(response.body.message).toEqual(['An airline with this code already exists']);
      expect(await airlines.countDocuments()).toBe(1);
    });
  });

  describe('GET /api/airlines/:id', () => {
    it('returns a profile publicly and 404s for missing or malformed IDs', async () => {
      const airline = await createAirline('MS', 'EgyptAir');
      await request(app.getHttpServer()).get(`/api/airlines/${airline.id}`).expect(200, airline);
      await request(app.getHttpServer()).get(`/api/airlines/${new Types.ObjectId()}`).expect(404);
      await request(app.getHttpServer()).get('/api/airlines/not-an-id').expect(404);
    });
  });

  describe('PATCH /api/airlines/:id', () => {
    function patch(id: string, cookie?: string) {
      const req = request(app.getHttpServer()).patch(`/api/airlines/${id}`);
      if (cookie) req.set('Cookie', cookie);
      return req;
    }

    it("lets an airline moderator edit their own airline's name and code", async () => {
      const airline = await createAirline('MS', 'EgyptAir');
      const moderator = await login(UserRole.AirlineModerator, airline.id);

      const response = await patch(airline.id, moderator).field('name', 'Egypt Air').field('code', 'mx').expect(200);
      expect(response.body).toEqual({ ...airline, name: 'Egypt Air', code: 'MX' });
    });

    it("replaces their own airline's logo through GEN-08", async () => {
      const airline = await createAirline('MS', 'EgyptAir');
      const moderator = await login(UserRole.AirlineModerator, airline.id);

      const response = await patch(airline.id, moderator)
        .attach('files', JPEG, { filename: 'new.jpg', contentType: 'image/jpeg' })
        .expect(200);

      expect(response.body.logo.assetId).not.toBe(airline.logo.assetId);
      expect(response.body.logo.url).toMatch(/\.jpg$/);
      expect(await assets.countDocuments({ entityType: MediaEntityType.AirlineLogo, entityId: airline.id })).toBe(1);
      expect(await assets.findById(airline.logo.assetId)).toBeNull();
      expect(await readdir(storageDir)).toEqual([response.body.logo.url.split('/').at(-1)]);
    });

    it('keeps the current logo when an invalid replacement is uploaded', async () => {
      const airline = await createAirline('MS', 'EgyptAir');
      const moderator = await login(UserRole.AirlineModerator, airline.id);

      await patch(airline.id, moderator)
        .attach('files', Buffer.from('not an image'), { filename: 'bad.png', contentType: 'image/png' })
        .expect(400);
      await request(app.getHttpServer()).get(`/api/airlines/${airline.id}`).expect(200, airline);
      expect(await assets.findById(airline.logo.assetId)).not.toBeNull();
    });

    it("forbids an airline moderator from editing another airline's profile with 403", async () => {
      const own = await createAirline('MS', 'EgyptAir');
      const other = await createAirline('EK', 'Emirates');
      const moderator = await login(UserRole.AirlineModerator, own.id);

      await patch(other.id, moderator).field('name', 'Hijacked').expect(403);
      await patch(other.id, moderator)
        .attach('files', PNG, { filename: 'logo.png', contentType: 'image/png' })
        .expect(403);
      await request(app.getHttpServer()).get(`/api/airlines/${other.id}`).expect(200, other);
    });

    it('forbids a moderator with no airline assignment', async () => {
      const airline = await createAirline('MS', 'EgyptAir');
      const unassigned = await login(UserRole.AirlineModerator);
      await patch(airline.id, unassigned).field('name', 'X').expect(403);
    });

    it.each([UserRole.Administrator, UserRole.RegisteredUser, UserRole.HotelModerator])(
      'forbids a %s from editing with 403',
      async (role) => {
        const airline = await createAirline('MS', 'EgyptAir');
        const cookie = await login(role, airline.id);
        await patch(airline.id, cookie).field('name', 'X').expect(403);
      },
    );

    it('rejects unauthenticated edits with 401', async () => {
      const airline = await createAirline('MS', 'EgyptAir');
      await patch(airline.id).field('name', 'X').expect(401);
    });

    it('rejects invalid or empty edits with 400 and a taken code with 409', async () => {
      const airline = await createAirline('MS', 'EgyptAir');
      await createAirline('EK', 'Emirates');
      const moderator = await login(UserRole.AirlineModerator, airline.id);

      await patch(airline.id, moderator).field('code', 'ABC').expect(400);
      await patch(airline.id, moderator).field('name', '  ').expect(400);
      await patch(airline.id, moderator).expect(400);
      await patch(airline.id, moderator).field('name', 'X').field('assignedProviderId', airline.id).expect(400);
      await patch(airline.id, moderator).field('code', 'ek').expect(409);
      await request(app.getHttpServer()).get(`/api/airlines/${airline.id}`).expect(200, airline);
    });

    it('returns 404 for a missing airline', async () => {
      const missingId = new Types.ObjectId().toString();
      const moderator = await login(UserRole.AirlineModerator, missingId);
      await patch(missingId, moderator).field('name', 'X').expect(404);
    });
  });

  it('exposes no airline delete route', async () => {
    const airline = await createAirline('MS', 'EgyptAir');
    const admin = await login(UserRole.Administrator);
    await request(app.getHttpServer()).delete(`/api/airlines/${airline.id}`).set('Cookie', admin).expect(404);
  });
});
