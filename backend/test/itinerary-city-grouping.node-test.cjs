// Compile first; run separately from Jest: node --test test/itinerary-city-grouping.node-test.cjs
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { Test } = require('@nestjs/testing');
const { ValidationPipe, UnauthorizedException } = require('@nestjs/common');
const { getModelToken } = require('@nestjs/mongoose');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const request = require('supertest');
const { Itinerary, ItinerarySchema } = require('../dist/itineraries/schemas/itinerary.schema');
const { Country, CountrySchema } = require('../dist/common/reference/country.schema');
const { City, CitySchema } = require('../dist/common/reference/city.schema');
const { ItinerariesService } = require('../dist/itineraries/itineraries.service');
const { ItineraryCityGroupingService } = require('../dist/itineraries/itinerary-city-grouping.service');
const { ItinerariesController } = require('../dist/itineraries/itineraries.controller');
const { AuthorizationModule } = require('../dist/modules/authorization/authorization.module');
const { AccessTokenGuard } = require('../dist/modules/auth/access-token.guard');
const { AuthSessionService } = require('../dist/modules/auth/auth-session.service');
const { UserRole } = require('../dist/modules/auth/schemas/user.schema');

const ownerId = new mongoose.Types.ObjectId(), otherId = new mongoose.Types.ObjectId();
const grouping = new ItineraryCityGroupingService();
let mongo, connection, model, app;
before(async () => {
  mongo = await MongoMemoryServer.create();
  connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn09-isolated-test' }).asPromise();
  model = connection.model(Itinerary.name, ItinerarySchema);
  const countries = connection.model(Country.name, CountrySchema), cities = connection.model(City.name, CitySchema);
  await countries.create({ code: 'EG', name: 'Egypt' });
  // Different canonical IDs intentionally share a display name: grouping must never compare names.
  await cities.create(['city-a', 'city-b'].map((city_id) => ({ city_id, name: 'Shared display name', country_code: 'EG' })));
  const fixture = await Test.createTestingModule({
    imports: [AuthorizationModule], controllers: [ItinerariesController],
    providers: [ItinerariesService, ItineraryCityGroupingService, AccessTokenGuard,
      { provide: getModelToken(Itinerary.name), useValue: model },
      { provide: getModelToken(Country.name), useValue: countries },
      { provide: getModelToken(City.name), useValue: cities },
      { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token) => {
        if (token !== 'owner' && !Object.values(UserRole).includes(token)) throw new UnauthorizedException();
        return { id: (token === 'owner' ? ownerId : otherId).toString(), name: token,
          email: `${token}@example.com`, role: token === 'owner' ? UserRole.RegisteredUser : token, mustChangePassword: false };
      } } },
    ],
  }).compile();
  app = fixture.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true,
    transformOptions: { enableImplicitConversion: true } }));
  await app.init();
});
beforeEach(async () => { await model.deleteMany({}); }); // Fresh temporary database only.
after(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });
function call(method, path, cookie = 'owner') {
  const req = request(app.getHttpServer())[method](`/api/itineraries${path}`);
  return cookie ? req.set('Cookie', `access_token=${encodeURIComponent(cookie)}`) : req;
}
async function trip(ids = ['city-a', 'city-a', 'city-b', 'city-a']) {
  return model.create({ title: 'Grouping acceptance', ownerId, countries: ['EG'], startDate: '2028-02-28',
    days: ids.map((cityId) => ({ cityId, notes: '' })) });
}
function assertGroups(body, expected) {
  assert.deepEqual(body.cityGroups.map((group) => [group.cityId, group.numberOfDays]), expected);
  assert.deepEqual(body.cityGroups.flatMap((group) => group.dayIds), body.days.map((day) => day._id));
  for (const group of body.cityGroups) {
    assert.equal(group.city.city_id, group.cityId);
    assert.equal(group.city.name, 'Shared display name');
    assert.equal(group.budgetSubtotal, null);
    assert.equal(group.budgetStatus, 'complete');
    assert.deepEqual(group.budgetSubtotals, []);
    assert.equal(group.numberOfDays, group.endDayNumber - group.startDayNumber + 1);
    assert.equal(group.startDate, body.days[group.startDayNumber - 1].date);
    assert.equal(group.endDate, body.days[group.endDayNumber - 1].date);
  }
}
test('unit: merges consecutive IDs, separates return visits, preserves IDs and derives leap dates without mutation', () => {
  const days = ['city-a', 'city-a', 'city-b', 'city-a'].map((cityId) => ({ _id: new mongoose.Types.ObjectId(), cityId, notes: '' }));
  const original = structuredClone(days.map((day) => ({ ...day, _id: day._id.toString() })));
  const result = grouping.summarize(new Date('2028-02-28'), days);
  assert.deepEqual(result.map((group) => [group.cityId, group.numberOfDays]), [['city-a', 2], ['city-b', 1], ['city-a', 1]]);
  assert.deepEqual(result.map((group) => [group.startDate, group.endDate]), [['2028-02-28', '2028-02-29'], ['2028-03-01', '2028-03-01'], ['2028-03-02', '2028-03-02']]);
  assert.deepEqual(result.flatMap((group) => group.dayIds), days.map((day) => day._id));
  assert.deepEqual(days.map((day) => ({ ...day, _id: day._id.toString() })), original);
});
test('unit: empty/single/60-day groups and unknown budgets are explicit', () => {
  assert.deepEqual(grouping.summarize(new Date(), []), []);
  for (const count of [1, 60]) {
    const result = grouping.summarize(new Date('2026-12-31'), Array.from({ length: count }, () => ({ _id: new mongoose.Types.ObjectId(), cityId: 'city-a', notes: '' })));
    assert.equal(result.length, 1); assert.equal(result[0].numberOfDays, count);
    assert.equal(result[0].budgetSubtotal, null); assert.equal(result[0].budgetStatus, 'complete');
  }
});
test('unit: rejects missing/blank cities rather than creating an undefined group', () => {
  for (const cityId of [undefined, null, '', ' ']) {
    assert.throws(() => grouping.summarize(new Date(), [{ _id: new mongoose.Types.ObjectId(), cityId, notes: '' }]), /city reference is missing/);
  }
});
test('detail/list resolve canonical names, separate equal names with different IDs and do not persist groups', async () => {
  const record = await trip();
  const detail = await call('get', `/${record.id}`).expect(200);
  assertGroups(detail.body, [['city-a', 2], ['city-b', 1], ['city-a', 1]]);
  const list = await call('get', '').expect(200);
  assert.deepEqual(list.body.items[0].cityGroups, detail.body.cityGroups);
  assert.equal(Object.hasOwn(await model.findById(record._id).lean(), 'cityGroups'), false);
});
test('adding and changing city rebuilds group boundaries; notes changes preserve groups', async () => {
  const record = await trip(['city-a']);
  const added = await call('post', `/${record.id}/days`).send({ cityId: 'city-a' }).expect(201);
  assertGroups(added.body, [['city-a', 2]]);
  const edited = await call('patch', `/${record.id}/days/${added.body.days[1]._id}`).send({ cityId: 'city-b' }).expect(200);
  assertGroups(edited.body, [['city-a', 1], ['city-b', 1]]);
  const notes = await call('patch', `/${record.id}/days/${added.body.days[1]._id}`).send({ notes: 'New note' }).expect(200);
  assert.deepEqual(notes.body.cityGroups, edited.body.cityGroups);
});
test('deleting a separating visit merges adjacent groups and preserves survivor IDs', async () => {
  const record = await trip(['city-a', 'city-b', 'city-a']);
  const result = await call('delete', `/${record.id}/days/${record.days[1]._id}`).send({ confirm: true }).expect(200);
  assertGroups(result.body, [['city-a', 2]]);
  assert.deepEqual(result.body.cityGroups[0].dayIds, [record.days[0]._id.toString(), record.days[2]._id.toString()]);
});
test('reorder rebuilds visits and subsequent start-date changes rebuild group dates', async () => {
  const record = await trip(['city-a', 'city-b', 'city-a']);
  const reordered = await call('patch', `/${record.id}/days/reorder`).send({ dayId: record.days[2]._id.toString(), position: 2 }).expect(200);
  assertGroups(reordered.body, [['city-a', 2], ['city-b', 1]]);
  await call('patch', `/${record.id}`).send({ startDate: '2026-12-31' }).expect(200);
  const detail = await call('get', `/${record.id}`).expect(200);
  assertGroups(detail.body, [['city-a', 2], ['city-b', 1]]);
  assert.deepEqual(detail.body.cityGroups.map((group) => [group.startDate, group.endDate]), [['2026-12-31', '2027-01-01'], ['2027-01-02', '2027-01-02']]);
});
test('missing, null, blank, unknown and display-name cities are rejected without writes', async () => {
  const record = await trip(); const before = await model.findById(record._id).lean();
  for (const body of [{}, { cityId: null }, { cityId: '' }, { cityId: ' ' }, { cityId: 'unknown' }, { cityId: 'Shared display name' }]) {
    await call('post', `/${record.id}/days`).send(body).expect(400);
  }
  await call('patch', `/${record.id}/days/${record.days[0]._id}`).send({ cityId: null }).expect(400);
  assert.deepEqual(await model.findById(record._id).lean(), before);
});
test('empty itineraries and deletion of the final day return empty group lists', async () => {
  const empty = await trip([]);
  const detail = await call('get', `/${empty.id}`).expect(200); assertGroups(detail.body, []);
  const single = await trip(['city-a']);
  const deleted = await call('delete', `/${single.id}/days/${single.days[0]._id}`).send({ confirm: true }).expect(200);
  assertGroups(deleted.body, []);
});
for (const role of Object.values(UserRole)) {
  test(`private grouping data and all day mutations reject a distinct ${role}`, async () => {
    const record = await trip(); const before = await model.findById(record._id).lean();
    assert.notEqual(otherId.toString(), ownerId.toString());
    await call('get', `/${record.id}`, role).expect(404);
    const list = await call('get', '', role).expect(200); assert.deepEqual(list.body.items, []);
    await call('post', `/${record.id}/days`, role).send({ cityId: 'city-a' }).expect(404);
    await call('patch', `/${record.id}/days/${record.days[0]._id}`, role).send({ cityId: 'city-b' }).expect(404);
    await call('patch', `/${record.id}/days/reorder`, role).send({ dayId: record.days[0]._id.toString(), position: 2 }).expect(404);
    await call('delete', `/${record.id}/days/${record.days[0]._id}`, role).send({ confirm: true }).expect(404);
    assert.deepEqual(await model.findById(record._id).lean(), before);
  });
}
test('unauthenticated private detail is rejected', async () => {
  const record = await trip(); await call('get', `/${record.id}`, '').expect(401);
});
test('OpenAPI documents deprecated scalar and exact source-currency subtotals', () => {
  const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build());
  const properties = doc.components.schemas.ItineraryCityGroupDto.properties;
  assert.equal(properties.budgetSubtotal.type, 'number'); assert.equal(properties.budgetSubtotal.nullable, true);
  assert.deepEqual(properties.budgetStatus.enum, ['complete', 'incomplete']);
  assert.equal(properties.budgetSubtotals.type, 'array');
});
