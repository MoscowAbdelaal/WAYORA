import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { validationExceptionFactory } from '../src/common/validation/validation-error.util';
import { AirlineCancellationPolicyController } from '../src/modules/airlines/airline-cancellation-policy.controller';
import { AirlineCancellationPolicyService } from '../src/modules/airlines/airline-cancellation-policy.service';
import { Airline, AirlineSchema } from '../src/modules/airlines/schemas/airline.schema';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService, AuthenticatedUser } from '../src/modules/auth/auth-session.service';
import { User, UserRole, UserSchema } from '../src/modules/auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../src/modules/authorization/resource-access.policy';
import { RoleGuard } from '../src/modules/authorization/role.guard';

jest.setTimeout(120_000);

const valid = {
  tiers: [
    { daysBeforeDeparture: 30, refundPercentage: 100 },
    { daysBeforeDeparture: 14, refundPercentage: 50 },
    { daysBeforeDeparture: 7, refundPercentage: 25 },
  ],
};

describe('Cancellation policy endpoints (e2e, FLT-09)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let airlines: Model<Airline>;
  let users: Model<User>;
  let app: INestApplication<App>;
  let sessions: Map<string, AuthenticatedUser>;
  let ms: Types.ObjectId;
  let msModerator: string;

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-cancel-policy-e2e' }).asPromise();
    airlines = connection.model(Airline.name, AirlineSchema) as unknown as Model<Airline>;
    users = connection.model(User.name, UserSchema) as unknown as Model<User>;
  });

  beforeEach(async () => {
    await Promise.all([airlines.deleteMany({}), users.deleteMany({})]);
    sessions = new Map();
    const fixture = await Test.createTestingModule({
      controllers: [AirlineCancellationPolicyController],
      providers: [
        AirlineCancellationPolicyService,
        ResourceAccessPolicy,
        AccessTokenGuard,
        RoleGuard,
        Reflector,
        { provide: getModelToken(Airline.name), useValue: airlines },
        { provide: getModelToken(User.name), useValue: users },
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
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: validationExceptionFactory,
    }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    ms = (await airlines.create({ name: 'EgyptAir', code: 'MS', logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
    msModerator = await login(UserRole.AirlineModerator, ms);
  });

  afterEach(async () => app.close());

  afterAll(async () => {
    await connection?.close();
    await mongo?.stop();
  });

  async function login(role: UserRole, assignedProviderId?: Types.ObjectId): Promise<string> {
    const user = await users.create({
      name: role, email: `${new Types.ObjectId()}@example.com`, passwordHash: 'hash', role,
      termsAndPrivacyConsent: true, assignedProviderId: assignedProviderId ?? null,
    });
    const token = `token-${user.id}`;
    sessions.set(token, { id: user.id, name: user.name, email: user.email, role, mustChangePassword: false });
    return `access_token=${token}`;
  }

  const put = (airlineId: string, body: unknown, cookie?: string) => {
    const req = request(app.getHttpServer()).put(`/api/airlines/${airlineId}/cancellation-policy`);
    if (cookie) req.set('Cookie', cookie);
    return req.send(body as object);
  };
  const stored = async () => (await airlines.findById(ms).lean())!.cancellationPolicy;

  it('saves a valid policy for the moderator\'s own airline, sorted, and serves it publicly', async () => {
    const response = await put(ms.toString(), valid, msModerator).expect(200);
    expect(response.body).toMatchObject({
      airlineId: ms.toString(),
      configured: true,
      version: 1,
      tiers: [
        { daysBeforeDeparture: 7, refundPercentage: 25 },
        { daysBeforeDeparture: 14, refundPercentage: 50 },
        { daysBeforeDeparture: 30, refundPercentage: 100 },
      ],
    });
    await request(app.getHttpServer()).get(`/api/airlines/${ms}/cancellation-policy`).expect(200, response.body);
  });

  it('accepts refund percentages of exactly 0 and 100, decimals, and an empty tier list', async () => {
    await put(ms.toString(), { tiers: [{ daysBeforeDeparture: 0, refundPercentage: 0 }, { daysBeforeDeparture: 10, refundPercentage: 100 }] }, msModerator).expect(200);
    await put(ms.toString(), { tiers: [{ daysBeforeDeparture: 3, refundPercentage: 12.5 }] }, msModerator).expect(200);
    const empty = await put(ms.toString(), { tiers: [] }, msModerator).expect(200);
    expect(empty.body).toMatchObject({ version: 3, tiers: [] });
  });

  it.each([
    ['negative threshold', { daysBeforeDeparture: -1, refundPercentage: 50 }, 'tiers.1.daysBeforeDeparture'],
    ['non-integer threshold', { daysBeforeDeparture: 2.5, refundPercentage: 50 }, 'tiers.1.daysBeforeDeparture'],
    ['threshold as a string', { daysBeforeDeparture: '5', refundPercentage: 50 }, 'tiers.1.daysBeforeDeparture'],
    ['percentage below 0', { daysBeforeDeparture: 3, refundPercentage: -0.5 }, 'tiers.1.refundPercentage'],
    ['percentage above 100', { daysBeforeDeparture: 3, refundPercentage: 100.01 }, 'tiers.1.refundPercentage'],
    ['percentage as a string', { daysBeforeDeparture: 3, refundPercentage: '50' }, 'tiers.1.refundPercentage'],
    ['missing threshold', { refundPercentage: 50 }, 'tiers.1.daysBeforeDeparture'],
    ['missing percentage', { daysBeforeDeparture: 3 }, 'tiers.1.refundPercentage'],
    ['extra field', { daysBeforeDeparture: 3, refundPercentage: 50, currency: 'EGP' }, 'tiers.1.currency'],
  ])('rejects a %s in one tier, names the tier, and saves nothing', async (_case, badTier, field) => {
    await put(ms.toString(), { tiers: [valid.tiers[0], badTier, valid.tiers[2]] }, msModerator)
      .expect(400)
      .expect((response) => {
        expect(response.body.error).toEqual(expect.arrayContaining([expect.objectContaining({ field })]));
      });
    expect(await stored()).toBeNull();
  });

  it('rejects duplicate thresholds with the duplicated tier named, and keeps the previous policy', async () => {
    await put(ms.toString(), valid, msModerator).expect(200);
    const response = await put(ms.toString(), {
      tiers: [{ daysBeforeDeparture: 7, refundPercentage: 25 }, { daysBeforeDeparture: 7, refundPercentage: 40 }],
    }, msModerator).expect(400);
    expect(response.body.error).toEqual([
      { field: 'tiers.1.daysBeforeDeparture', messages: ['daysBeforeDeparture 7 duplicates tiers.0; thresholds must be unique'] },
    ]);
    expect(await stored()).toMatchObject({ version: 1, tiers: [{ daysBeforeDeparture: 7 }, { daysBeforeDeparture: 14 }, { daysBeforeDeparture: 30 }] });
  });

  it.each([
    ['a missing tiers field', {}],
    ['tiers that is not a list', { tiers: { daysBeforeDeparture: 1, refundPercentage: 10 } }],
    ['an extra top-level field', { ...valid, airlineId: new Types.ObjectId().toString() }],
  ])('rejects %s with 400', async (_case, body) => {
    await put(ms.toString(), body, msModerator).expect(400);
    expect(await stored()).toBeNull();
  });

  it('rejects unauthenticated requests, other roles, and moderators of other airlines', async () => {
    await put(ms.toString(), valid).expect(401);
    for (const role of [UserRole.RegisteredUser, UserRole.Administrator, UserRole.HotelModerator]) {
      await put(ms.toString(), valid, await login(role, ms)).expect(403);
    }
    const ek = (await airlines.create({ name: 'Emirates', code: 'EK', logo: { assetId: 'a', url: 'http://x/y.png' } }))._id;
    const response = await put(ms.toString(), valid, await login(UserRole.AirlineModerator, ek)).expect(403);
    expect(response.body.message).toBe('Airline moderators can edit only their own airline profile');
    expect(await stored()).toBeNull();
  });

  it('returns 404 for a missing airline', async () => {
    const missing = new Types.ObjectId();
    await put(missing.toString(), valid, await login(UserRole.AirlineModerator, missing)).expect(404);
    await request(app.getHttpServer()).get(`/api/airlines/${new Types.ObjectId()}/cancellation-policy`).expect(404);
    await request(app.getHttpServer()).get('/api/airlines/not-an-id/cancellation-policy').expect(404);
  });
});
