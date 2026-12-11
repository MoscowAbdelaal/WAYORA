import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { App } from 'supertest/types';
import { Country, CountrySchema } from '../src/common/reference/country.schema';
import { City, CitySchema } from '../src/common/reference/city.schema';
import { Itinerary, ItinerarySchema } from '../src/itineraries/schemas/itinerary.schema';
import { ItinerariesService } from '../src/itineraries/itineraries.service';
import { ItinerariesController } from '../src/itineraries/itineraries.controller';
import { PublicItinerariesController } from '../src/itineraries/public-itineraries.controller';
import { AuthorizationModule } from '../src/modules/authorization/authorization.module';
import { AccessTokenGuard } from '../src/modules/auth/access-token.guard';
import { AuthSessionService } from '../src/modules/auth/auth-session.service';
import { AccountStatus, User, UserRole, UserSchema } from '../src/modules/auth/schemas/user.schema';

describe('ITN-20 visibility with HTTP and isolated MongoDB', () => {
  let app: INestApplication<App>;
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let itineraries: Model<Itinerary>;
  let users: Model<User>;
  const ownerId = new Types.ObjectId();
  const otherId = new Types.ObjectId();
  const input = { title: 'Visibility trip', countries: ['EG'], startDate: '2026-12-31' };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-visibility-test' }).asPromise();
    itineraries = connection.model<Itinerary>(Itinerary.name, ItinerarySchema) as unknown as Model<Itinerary>;
    users = connection.model<User>(User.name, UserSchema) as unknown as Model<User>;
    const countries = connection.model(Country.name, CountrySchema);
    const cities = connection.model(City.name, CitySchema);
    await countries.create({ code: 'EG', name: 'Egypt' });
    await users.create([
      { _id: ownerId, name: 'Owner', email: 'owner@example.com', passwordHash: 'test-fixture-only', termsAndPrivacyConsent: true },
      { _id: otherId, name: 'Other', email: 'other@example.com', passwordHash: 'test-fixture-only', termsAndPrivacyConsent: true },
    ]);
    const fixture = await Test.createTestingModule({
      imports: [AuthorizationModule], controllers: [PublicItinerariesController, ItinerariesController],
      providers: [ItinerariesService, AccessTokenGuard,
        { provide: getModelToken(Itinerary.name), useValue: itineraries },
        { provide: getModelToken(Country.name), useValue: countries },
        { provide: getModelToken(City.name), useValue: cities },
        { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token: string) => {
          if (token !== 'owner' && !token.startsWith('other:')) throw new UnauthorizedException();
          return { id: (token === 'owner' ? ownerId : otherId).toString(), name: 'Test', email: 'test@example.com',
            role: token === 'owner' ? UserRole.RegisteredUser : token.slice(6), mustChangePassword: false };
        } } },
      ],
    }).compile();
    app = fixture.createNestApplication(); app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: true } }));
    await app.init();
  }, 60000);
  beforeEach(async () => {
    await itineraries.deleteMany({});
    await users.updateOne({ _id: ownerId }, { $set: { status: AccountStatus.Active } });
  });
  afterAll(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });

  async function create() {
    const response = await request(app.getHttpServer()).post('/api/itineraries').set('Cookie', 'access_token=owner').send(input).expect(201);
    return response.body._id as string;
  }
  async function visibility(id: string, value: string) {
    return request(app.getHttpServer()).patch(`/api/itineraries/${id}`).set('Cookie', 'access_token=owner').send({ visibility: value }).expect(200);
  }

  it.each([UserRole.Administrator, UserRole.HotelModerator, UserRole.AirlineModerator])(
    'rejects itinerary creation by %s without writing data',
    async (role) => {
      await request(app.getHttpServer())
        .post('/api/itineraries')
        .set('Cookie', `access_token=other:${role}`)
        .send(input)
        .expect(403);

      expect(await itineraries.countDocuments()).toBe(0);
    },
  );

  it('defaults to Private, publishes for anonymous discovery/viewing, then immediately hides again without losing data', async () => {
    const id = await create();
    const before = await itineraries.findById(id).lean();
    expect(before!.visibility).toBe('Private');
    expect((await request(app.getHttpServer()).get('/api/itineraries/public/search').expect(200)).body.total).toBe(0);
    await request(app.getHttpServer()).get(`/api/itineraries/public/${id}`).expect(404);
    await visibility(id, 'Public');
    const search = await request(app.getHttpServer()).get('/api/itineraries/public/search').expect(200);
    expect(search.body.total).toBe(1);
    expect(search.body.items[0]).toMatchObject({ _id: id, visibility: 'Public', countries: [{ code: 'EG', name: 'Egypt' }] });
    const detail = await request(app.getHttpServer()).get(`/api/itineraries/public/${id}`).expect('Cache-Control', 'no-store').expect(200);
    expect(detail.body.author).toEqual({ _id: ownerId.toString(), name: 'Owner' });
    expect(detail.body).not.toHaveProperty('ownerId');
    expect(detail.body.author).not.toHaveProperty('email');
    expect(detail.body.author).not.toHaveProperty('passwordHash');
    await visibility(id, 'Private');
    expect((await request(app.getHttpServer()).get('/api/itineraries/public/search').expect(200)).body.total).toBe(0);
    await request(app.getHttpServer()).get(`/api/itineraries/public/${id}`).expect(404);
    const after = await itineraries.findById(id).lean();
    expect(after).toMatchObject({ _id: before!._id, ownerId, title: before!.title, countries: before!.countries, startDate: before!.startDate, createdAt: before!.createdAt, visibility: 'Private' });
    const { updatedAt: beforeUpdated, ...beforeData } = before!;
    const { updatedAt: afterUpdated, ...afterData } = after!;
    expect(afterData).toEqual(beforeData);
    expect(afterUpdated.getTime()).toBeGreaterThanOrEqual(beforeUpdated.getTime());
  });

  it.each(Object.values(UserRole))('lets non-owner %s view Public data but not edit visibility, content, or delete', async (role) => {
    const id = await create(); await visibility(id, 'Public');
    const before = await itineraries.findById(id).lean();
    const cookie = `access_token=other:${role}`;
    await request(app.getHttpServer()).get(`/api/itineraries/public/${id}`).set('Cookie', cookie).expect(200);
    for (const body of [{ visibility: 'Private' }, { title: 'Unauthorized' }]) {
      await request(app.getHttpServer()).patch(`/api/itineraries/${id}`).set('Cookie', cookie).send(body).expect(404);
    }
    await request(app.getHttpServer()).delete(`/api/itineraries/${id}`).set('Cookie', cookie).expect(404);
    expect(await itineraries.findById(id).lean()).toEqual(before);
  });

  it.each(['public', 'private', '', 'Friends', null, 1, true, ['Public']])('rejects invalid visibility %j without writes', async (value) => {
    const id = await create(); const before = await itineraries.findById(id).lean();
    await request(app.getHttpServer()).patch(`/api/itineraries/${id}`).set('Cookie', 'access_token=owner').send({ visibility: value }).expect(400);
    expect(await itineraries.findById(id).lean()).toEqual(before);
  });

  it('prevents publication at creation and requires authentication to update', async () => {
    await request(app.getHttpServer()).post('/api/itineraries').set('Cookie', 'access_token=owner').send({ ...input, visibility: 'Public' }).expect(400);
    const id = await create();
    await request(app.getHttpServer()).patch(`/api/itineraries/${id}`).send({ visibility: 'Public' }).expect(401);
    await request(app.getHttpServer()).patch(`/api/itineraries/${id}`).set('Cookie', 'access_token=invalid').send({ visibility: 'Public' }).expect(401);
    await request(app.getHttpServer()).patch(`/api/itineraries/public/${id}`).send({ visibility: 'Public' }).expect(404);
  });

  it('excludes deleted records and deactivated authors from public search and direct viewing', async () => {
    const id = await create(); await visibility(id, 'Public');
    await users.updateOne({ _id: ownerId }, { $set: { status: AccountStatus.Deactivated } });
    expect((await request(app.getHttpServer()).get('/api/itineraries/public/search').expect(200)).body.total).toBe(0);
    await request(app.getHttpServer()).get(`/api/itineraries/public/${id}`).expect(404);
    await users.updateOne({ _id: ownerId }, { $set: { status: AccountStatus.Active } });
    await request(app.getHttpServer()).delete(`/api/itineraries/${id}`).set('Cookie', 'access_token=owner').expect(200);
    expect((await request(app.getHttpServer()).get('/api/itineraries/public/search').expect(200)).body.total).toBe(0);
    await request(app.getHttpServer()).get(`/api/itineraries/public/${id}`).expect(404);
  });

  it('paginates public-only rows and counts and rejects private visibility query overrides', async () => {
    const publicTrips: Partial<Itinerary>[] = Array.from({ length: 12 }, (_, index) => ({
      ...input,
      startDate: new Date(input.startDate),
      ownerId,
      title: `Public ${index}`,
      visibility: 'Public',
    }));
    await itineraries.create(publicTrips);
    await itineraries.create({ ...input, ownerId });
    const response = await request(app.getHttpServer()).get('/api/itineraries/public/search?page=2').expect(200);
    expect(response.body).toMatchObject({ total: 12, page: 2, limit: 10, totalPages: 2 });
    expect(response.body.items).toHaveLength(2);
    expect(response.body.items.every((item: { visibility: string }) => item.visibility === 'Public')).toBe(true);
    await request(app.getHttpServer()).get('/api/itineraries/public/search?visibility=Private').expect(400);
    await request(app.getHttpServer()).get('/api/itineraries/public/search?limit=51').expect(400);
    await request(app.getHttpServer()).get('/api/itineraries/public/not-an-id').expect(404);
  });

  it('fails closed for legacy records without visibility and Public records without an author', async () => {
    const id = await create();
    await itineraries.collection.updateOne({ _id: new Types.ObjectId(id) }, { $unset: { visibility: '' } });
    const orphan = await itineraries.create({ ...input, ownerId: new Types.ObjectId(), visibility: 'Public' });
    expect((await request(app.getHttpServer()).get('/api/itineraries/public/search').expect(200)).body.total).toBe(0);
    await request(app.getHttpServer()).get(`/api/itineraries/public/${id}`).expect(404);
    await request(app.getHttpServer()).get(`/api/itineraries/public/${orphan.id}`).expect(404);
  });
});
