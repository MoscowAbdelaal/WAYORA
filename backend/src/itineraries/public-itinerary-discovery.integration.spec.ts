import { Test } from '@nestjs/testing';
import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { City, CitySchema } from '../common/reference/city.schema';
import { Attraction, AttractionSchema } from '../common/reference/attraction.schema';
import { User, UserSchema, UserRole, AccountStatus } from '../modules/auth/schemas/user.schema';
import { ItinerariesService } from './itineraries.service';
import { ItinerariesController } from './itineraries.controller';
import { PublicItinerariesController } from './public-itineraries.controller';
import { AuthorizationModule } from '../modules/authorization/authorization.module';
import { AuthSessionService } from '../modules/auth/auth-session.service';
import { validationExceptionFactory } from '../common/validation/validation-error.util';

describe('ITN-21 public discovery, detail and independent cloning', () => {
  let mongo: MongoMemoryServer, connection: Connection, app: INestApplication;
  let trips: Model<Itinerary>, users: Model<User>, countries: Model<Country>, cities: Model<City>, attractions: Model<Attraction>;
  const owner = new Types.ObjectId(), viewer = new Types.ObjectId();
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn21-isolated' }).asPromise();
    trips = connection.model(Itinerary.name, ItinerarySchema); users = connection.model(User.name, UserSchema);
    countries = connection.model(Country.name, CountrySchema); cities = connection.model(City.name, CitySchema);
    attractions = connection.model(Attraction.name, AttractionSchema);
    await countries.create([{ code: 'EG', name: 'Egypt', currency: 'EGP' }, { code: 'FR', name: 'France', currency: 'EUR' }]);
    await cities.create([{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, { city_id: 'paris', name: 'Paris', country_code: 'FR' }]);
    await attractions.create({ attraction_id: 'museum', name: 'Canonical Museum', city_id: 'cairo' });
    const module = await Test.createTestingModule({ imports: [AuthorizationModule],
      controllers: [PublicItinerariesController, ItinerariesController], providers: [ItinerariesService,
        { provide: getModelToken(Itinerary.name), useValue: trips }, { provide: getModelToken(Country.name), useValue: countries },
        { provide: getModelToken(City.name), useValue: cities }, { provide: getModelToken(Attraction.name), useValue: attractions },
        { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token: string) => {
          if (!['owner', 'viewer', 'forced'].includes(token) && !Object.values(UserRole).includes(token as UserRole)) throw new UnauthorizedException();
          return { id: (token === 'owner' ? owner : viewer).toString(), name: token, email: 'fixture@example.com',
            role: Object.values(UserRole).includes(token as UserRole) ? token : UserRole.RegisteredUser, mustChangePassword: token === 'forced' };
        } } },
      ] }).compile();
    app = module.createNestApplication(); app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true }, exceptionFactory: validationExceptionFactory }));
    await app.init();
  }, 60000);
  beforeEach(async () => {
    await trips.deleteMany({}); await users.deleteMany({}); await connection.collection('media_assets').deleteMany({});
    for (const [id, name] of [[owner, 'Original Author'], [viewer, 'Cloning User']] as const) {
      await users.create({ _id: id, name, email: `${id}@example.com`, passwordHash: 'test-only', termsAndPrivacyConsent: true });
    }
  });
  afterAll(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });
  const get = (path: string) => request(app.getHttpServer()).get('/api' + path);
  const clone = (id: string, token = 'viewer') => {
    const req = request(app.getHttpServer()).post(`/api/itineraries/${id}/clone`);
    return token ? req.set('Cookie', `access_token=${encodeURIComponent(token)}`) : req;
  };
  async function source(visibility: 'Public' | 'Private' = 'Public', title = 'River holiday') {
    const dayId = new Types.ObjectId();
    return trips.create({ title, countries: ['EG'], startDate: '2026-12-01', ownerId: owner, visibility, numberOfDays: 2, cityIds: ['cairo'],
      days: [{ _id: dayId, cityId: 'cairo', notes: 'Original note',
        activities: [{ name: 'Museum visit', description: 'Description', time: '10:30', cost: '3.50', costCurrency: 'EGP', attractionId: 'museum' }, { name: 'Custom walk' }],
        budgetEntries: [{ category: 'Food', amount: '10.25', currency: 'EGP' }] }, { cityId: 'cairo', notes: '' }],
      transportCosts: [{ mode: 'Train', fromCityId: 'cairo', toCityId: 'paris', dayId, amount: '20.75', currency: 'EUR' }] });
  }
  it('lets guests discover and view Public days, activities, author and exact source-currency budgets', async () => {
    const s = await source();
    const list = await get('/itineraries/public/search').expect(200);
    expect(list.body.total).toBe(1); expect(list.body.items[0].author).toEqual({ _id: owner.toString(), name: 'Original Author' });
    const detail = (await get(`/itineraries/public/${s.id}`).expect(200)).body;
    expect(detail.days).toHaveLength(2); expect(detail.days[0].activities[0].attractionId).toBe('museum');
    expect(detail.days[0].activities[1].name).toBe('Custom walk'); expect(detail.days[0].city.name).toBe('Cairo');
    expect(detail.budget.byCurrency).toEqual(expect.arrayContaining([expect.objectContaining({ currency: 'EGP', total: '13.75' }), expect.objectContaining({ currency: 'EUR', total: '20.75' })]));
    expect(detail.ownerId).toBeUndefined(); expect(detail.author.email).toBeUndefined(); expect(detail.author.passwordHash).toBeUndefined();
  });
  it('keeps a suspended user’s Public itinerary visible and available to clone', async () => {
    const s = await source();
    await users.updateOne({ _id: owner }, { $set: { status: AccountStatus.Suspended } });

    const list = (await get('/itineraries/public/search').expect(200)).body;
    expect(list.total).toBe(1);
    expect((await get(`/itineraries/public/${s.id}`).expect(200)).body.author).toEqual({
      _id: owner.toString(),
      name: 'Original Author',
    });
    await clone(s.id).expect(201);
  });
  it.each(['River', 'egypt', 'CAIRO'])('matches literal keyword %s in title or canonical reference display names', async (keyword) => {
    await source(); expect((await get('/itineraries/public/search').query({ keyword }).expect(200)).body.total).toBe(1);
  });
  it('escapes regex characters and combines all filters with AND and inclusive duration bounds', async () => {
    await source();
    expect((await get('/itineraries/public/search').query({ keyword: '.*' }).expect(200)).body.total).toBe(0);
    expect((await get('/itineraries/public/search').query({ keyword: 'river', country: 'EG', cityId: 'cairo', minDuration: 2, maxDuration: 2 }).expect(200)).body.total).toBe(1);
    for (const query of [{ country: 'FR' }, { cityId: 'paris' }, { minDuration: 3 }, { maxDuration: 1 }]) {
      expect((await get('/itineraries/public/search').query(query).expect(200)).body.total).toBe(0);
    }
  });
  it.each([{ minDuration: 3, maxDuration: 1 }, { minDuration: -1 }, { maxDuration: 61 }, { minDuration: 1.5 },
    { country: 'XX' }, { country: 'Egypt' }, { cityId: 'missing' }, { cityId: 'Cairo' }, { page: 0 }, { limit: 51 }, { keyword: 'x'.repeat(101) }, { unknown: 'value' }])(
    'rejects invalid filters %j', async (query) => { await get('/itineraries/public/search').query(query).expect(400); });
  it('paginates deterministically and returns valid empty results', async () => {
    expect((await get('/itineraries/public/search').expect(200)).body).toEqual({
      items: [], total: 0, page: 1, limit: 10, totalPages: 0,
    });
    await source(); await source('Public', 'Second');
    const first = (await get('/itineraries/public/search').query({ limit: 1 }).expect(200)).body;
    const second = (await get('/itineraries/public/search').query({ limit: 1, page: 2 }).expect(200)).body;
    expect(first.totalPages).toBe(2); expect(first.items[0]._id).not.toBe(second.items[0]._id);
  });
  it('derives duration and city filters from stored days even when legacy summaries are stale', async () => {
    const s = await source(); await trips.updateOne({ _id: s._id }, { $set: { numberOfDays: 0, cityIds: [] } });
    expect((await get('/itineraries/public/search').query({ cityId: 'cairo', minDuration: 2, maxDuration: 2 }).expect(200)).body.total).toBe(1);
  });
  it('allows authenticated users to search and view, and treats malformed IDs as unavailable', async () => {
    const s = await source();
    await get('/itineraries/public/search').set('Cookie', 'access_token=viewer').expect(200);
    await get(`/itineraries/public/${s.id}`).set('Cookie', 'access_token=viewer').expect(200);
    await get('/itineraries/public/not-an-id').expect(404); await clone('not-an-id').expect(404);
  });
  it('clones an empty itinerary with valid attribution and independent defaults', async () => {
    const s = await trips.create({ title: 'Empty', countries: ['EG'], ownerId: owner, visibility: 'Public', startDate: '2026-12-01' });
    const result = (await clone(s.id).expect(201)).body;
    expect(result.days).toEqual([]); expect(result.numberOfDays).toBe(0); expect(result.visibility).toBe('Private');
    expect(result.attribution.authorId).toBe(owner.toString());
  });
  it('assigns ownership server-side and does not allow injected attribution or visibility', async () => {
    const s = await source();
    const result = (await clone(s.id).send({ ownerId: owner.toString(), visibility: 'Public', attribution: { authorId: viewer.toString() } }).expect(201)).body;
    expect(result.ownerId).toBe(viewer.toString()); expect(result.visibility).toBe('Private'); expect(result.attribution.authorId).toBe(owner.toString());
  });
  it('rejects Private, removed, soft-deleted and deactivated-author sources for search/detail/clone', async () => {
    const s = await source('Private');
    for (const changes of [{ visibility: 'Private' }, { visibility: 'Public', isDeleted: true }, { visibility: 'Public', deletedAt: new Date() }]) {
      await trips.collection.updateOne({ _id: s._id }, { $set: changes });
      expect((await get('/itineraries/public/search').expect(200)).body.total).toBe(0);
      await get(`/itineraries/public/${s.id}`).expect(404); await clone(s.id).expect(404);
    }
    await trips.collection.updateOne({ _id: s._id }, { $unset: { isDeleted: '', deletedAt: '' }, $set: { visibility: 'Public' } });
    await users.updateOne({ _id: owner }, { $set: { status: AccountStatus.Deactivated } });
    await get(`/itineraries/public/${s.id}`).expect(404); await clone(s.id).expect(404);
    await trips.deleteOne({ _id: s._id }); await get(`/itineraries/public/${s.id}`).expect(404); await clone(s.id).expect(404);
  });
  it('owner can publish and immediately make the itinerary private through the API', async () => {
    const s = await source('Private');
    const update = (visibility: 'Public' | 'Private') => request(app.getHttpServer()).patch(`/api/itineraries/${s.id}`)
      .set('Cookie', 'access_token=owner').send({ visibility });
    await get('/itineraries/public/search').expect(200).then((response) => expect(response.body.total).toBe(0));
    await update('Public').expect(200);
    expect((await get('/itineraries/public/search').expect(200)).body.total).toBe(1);
    await get(`/itineraries/public/${s.id}`).expect(200);
    await update('Private').expect(200);
    expect((await get('/itineraries/public/search').expect(200)).body.total).toBe(0);
    await get(`/itineraries/public/${s.id}`).expect(404); await clone(s.id).expect(404);
  });
  it('denies guests, invalid sessions and forced-password sessions permission to clone', async () => {
    const s = await source(); for (const [token, status] of [['', 401], ['invalid', 401], ['forced', 403]] as const) await clone(s.id, token).expect(status);
    expect(await trips.countDocuments()).toBe(1);
  });
  it('creates a Private independent graph with new IDs, remapped transport and durable author attribution, excluding media', async () => {
    const s = await source(), before = await trips.findById(s._id).lean();
    await connection.collection('media_assets').insertOne({ entityType: 'itinerary-activity', entityId: s.days[0].activities[0]._id.toString(), ownerId: owner.toString(), storageName: 'fixture.png' });
    const c = (await clone(s.id).expect(201)).body;
    expect(c.visibility).toBe('Private'); expect(c.ownerId).toBe(viewer.toString());
    expect(c.attribution).toEqual({ sourceItineraryId: s.id, authorId: owner.toString(), authorName: 'Original Author' });
    expect(c.days[0]._id).not.toBe(s.days[0]._id.toString()); expect(c.days[0].activities[0]._id).not.toBe(s.days[0].activities[0]._id.toString());
    expect(c.days[0].budgetEntries[0]._id).not.toBe(s.days[0].budgetEntries[0]._id.toString());
    expect(c.days[0].activities[0]).toMatchObject({ cost: 3.5, costCurrency: 'EGP', attractionId: 'museum', time: '10:30' });
    expect(c.days[0].budgetEntries[0]).toMatchObject({ amount: 10.25, currency: 'EGP' });
    expect(c.transportCosts[0]).toMatchObject({ dayId: c.days[0]._id, amount: 20.75, currency: 'EUR' });
    expect(c.transportCosts[0]._id).not.toBe(s.transportCosts[0]._id.toString());
    expect(await connection.collection('media_assets').countDocuments()).toBe(1);
    expect(await trips.findById(s._id).lean()).toEqual(before);
    await request(app.getHttpServer()).patch(`/api/itineraries/${c._id}/days/${c.days[0]._id}`).set('Cookie', 'access_token=viewer').send({ notes: 'Clone edit' }).expect(200);
    expect((await trips.findById(s._id))!.days[0].notes).toBe('Original note');
    await trips.updateOne({ _id: s._id }, { $set: { title: 'Original changed', 'days.0.activities.0.name': 'Changed attraction visit' } });
    expect((await trips.findById(c._id))!.days[0].activities[0].name).toBe('Museum visit');
    await trips.deleteOne({ _id: s._id });
    expect((await trips.findById(c._id))!.attribution!.authorName).toBe('Original Author');
  });
  it('deleting the clone preserves the complete original', async () => {
    const s = await source(), before = await trips.findById(s._id).lean(); const c = (await clone(s.id).expect(201)).body;
    await request(app.getHttpServer()).delete(`/api/itineraries/${c._id}`).set('Cookie', 'access_token=viewer').expect(200);
    expect(await trips.findById(s._id).lean()).toEqual(before);
  });
  it.each(Object.values(UserRole))('keeps another author Public itinerary read-only for %s', async (role) => {
    const s = await source();
    await request(app.getHttpServer()).patch(`/api/itineraries/${s.id}`).set('Cookie', `access_token=${encodeURIComponent(role)}`).send({ title: 'Attack' }).expect(404);
    await request(app.getHttpServer()).delete(`/api/itineraries/${s.id}`).set('Cookie', `access_token=${encodeURIComponent(role)}`).expect(404);
    await request(app.getHttpServer()).patch(`/api/itineraries/${s.id}/days/${s.days[0]._id}`).set('Cookie', `access_token=${encodeURIComponent(role)}`).send({ notes: 'Attack' }).expect(404);
    expect((await trips.findById(s._id))!.title).toBe('River holiday');
  });
  it('fails without inserting a partial clone when canonical attraction or transport-day references are invalid', async () => {
    const s = await source();
    await trips.collection.updateOne({ _id: s._id }, { $set: { 'days.0.activities.0.attractionId': 'missing' } }); await clone(s.id).expect(400);
    await trips.collection.updateOne({ _id: s._id }, { $set: { 'days.0.activities.0.attractionId': 'museum', 'transportCosts.0.dayId': new Types.ObjectId() } }); await clone(s.id).expect(400);
    expect(await trips.countDocuments()).toBe(1);
  });
  it('documents integer filters, full detail budget and clone authentication', () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth('access_token', { type: 'apiKey', in: 'cookie' }, 'accessCookie').build());
    const params = doc.paths['/api/itineraries/public/search'].get!.parameters as { name: string; schema: { type: string } }[];
    for (const name of ['page', 'limit', 'minDuration', 'maxDuration']) expect(params.find((p) => p.name === name)!.schema.type).toBe('integer');
    expect(doc.paths['/api/itineraries/{id}/clone'].post!.security).toBeDefined();
    expect(doc.components!.schemas!.PublicItineraryDetailDto).toBeDefined();
  });
});
