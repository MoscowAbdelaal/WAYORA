// Run after npm run build: node --test test/itinerary-reordering.node-test.cjs
// Uses Node's test runner because the current local Jest installation mismatches package.json.
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { Test } = require('@nestjs/testing');
const { ValidationPipe, UnauthorizedException } = require('@nestjs/common');
const { getModelToken } = require('@nestjs/mongoose');
const request = require('supertest');
const { Itinerary, ItinerarySchema } = require('../dist/itineraries/schemas/itinerary.schema');
const { Country, CountrySchema } = require('../dist/common/reference/country.schema');
const { City, CitySchema } = require('../dist/common/reference/city.schema');
const { ItinerariesService } = require('../dist/itineraries/itineraries.service');
const { ItinerariesController } = require('../dist/itineraries/itineraries.controller');
const { AuthorizationModule } = require('../dist/modules/authorization/authorization.module');
const { AccessTokenGuard } = require('../dist/modules/auth/access-token.guard');
const { AuthSessionService } = require('../dist/modules/auth/auth-session.service');
const { UserRole } = require('../dist/modules/auth/schemas/user.schema');
const { groupConsecutiveItineraryDays } = require('../dist/itineraries/itinerary-days');

let mongo, connection, model, app;
const ownerId = new mongoose.Types.ObjectId();
const otherId = new mongoose.Types.ObjectId();

before(async () => {
  mongo = await MongoMemoryServer.create();
  connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn08-isolated-test' }).asPromise();
  model = connection.model(Itinerary.name, ItinerarySchema);
  const countries = connection.model(Country.name, CountrySchema);
  const cities = connection.model(City.name, CitySchema);
  await countries.create([{ code: 'EG', name: 'Egypt' }, { code: 'AE', name: 'United Arab Emirates' }]);
  await cities.create([{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, { city_id: 'dubai', name: 'Dubai', country_code: 'AE' }]);
  const fixture = await Test.createTestingModule({
    imports: [AuthorizationModule], controllers: [ItinerariesController],
    providers: [ItinerariesService, AccessTokenGuard,
      { provide: getModelToken(Itinerary.name), useValue: model },
      { provide: getModelToken(Country.name), useValue: countries },
      { provide: getModelToken(City.name), useValue: cities },
      { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token) => {
        if (token !== 'owner' && !token.startsWith('other:')) throw new UnauthorizedException();
        return { id: (token === 'owner' ? ownerId : otherId).toString(), name: 'Test', email: 'test@example.com',
          role: token === 'owner' ? UserRole.RegisteredUser : token.slice(6), mustChangePassword: false };
      } } },
    ],
  }).compile();
  app = fixture.createNestApplication();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true,
    transformOptions: { enableImplicitConversion: true } }));
  await app.init();
});
beforeEach(async () => { await model.deleteMany({}); }); // Only this fresh temporary MongoDB instance.
after(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });

async function trip(count = 4) {
  return model.create({ title: 'Reorder acceptance', ownerId, countries: ['EG', 'AE'], startDate: '2028-02-28',
    days: Array.from({ length: count }, (_, index) => ({ cityId: index % 2 ? 'dubai' : 'cairo', notes: `Notes ${index + 1}` })),
  });
}
function move(record, dayId, position, cookie = 'owner') {
  const req = request(app.getHttpServer()).patch(`/api/itineraries/${record.id}/days/reorder`);
  if (cookie) req.set('Cookie', `access_token=${cookie}`);
  return req.send({ dayId, position });
}

for (const [label, from, position, order] of [
  ['first to last', 0, 4, [1, 2, 3, 0]], ['middle to first', 1, 1, [1, 0, 2, 3]], ['last to middle', 3, 2, [0, 3, 1, 2]],
]) {
  test(`moves ${label}; persists order, preserves contents, derives dates and groups`, async () => {
    const record = await trip();
    const response = await move(record, record.days[from]._id.toString(), position).expect(200);
    assert.deepEqual(response.body.days.map((day) => day._id), order.map((index) => record.days[index]._id.toString()));
    assert.deepEqual(response.body.days.map((day) => day.notes), order.map((index) => record.days[index].notes));
    assert.deepEqual(response.body.days.map((day) => day.dayNumber), [1, 2, 3, 4]);
    assert.deepEqual(response.body.days.map((day) => day.date), ['2028-02-28', '2028-02-29', '2028-03-01', '2028-03-02']);
    const persisted = await model.findById(record._id).lean();
    assert.deepEqual(persisted.days.map((day) => day._id.toString()), response.body.days.map((day) => day._id));
    assert.equal(persisted.numberOfDays, 4);
    assert.equal(persisted.title, record.title);
    assert.equal(persisted.visibility, 'Private');
    const groups = response.body.cityGroups;
    assert.equal(groups.reduce((total, group) => total + group.numberOfDays, 0), 4);
    assert.deepEqual(groups.flatMap((group) => group.dayIds), response.body.days.map((day) => day._id));
    assert.ok(groups.every((group) => ['Cairo', 'Dubai'].includes(group.city.name)));
    const detail = await request(app.getHttpServer()).get(`/api/itineraries/${record.id}`).set('Cookie', 'access_token=owner').expect(200);
    assert.deepEqual(detail.body.days, response.body.days);
    assert.deepEqual(detail.body.cityGroups, groups);
  });
}

test('moving a day to its current position is a no-op with no timestamp/data changes', async () => {
  const record = await trip(); const before = await model.findById(record._id).lean();
  await move(record, record.days[1]._id.toString(), 2).expect(200);
  assert.deepEqual(await model.findById(record._id).lean(), before);
});

for (const position of [0, -1, 5, 1.5, '2', null, true]) {
  test(`rejects invalid position ${JSON.stringify(position)} without writes`, async () => {
    const record = await trip(); const before = await model.findById(record._id).lean();
    await move(record, record.days[0]._id.toString(), position).expect(400);
    assert.deepEqual(await model.findById(record._id).lean(), before);
  });
}

test('rejects unknown, malformed and wrong-itinerary day identifiers', async () => {
  const record = await trip(); const other = await trip();
  const before = await model.findById(record._id).lean();
  await move(record, 'bad-id', 1).expect(400);
  await move(record, new mongoose.Types.ObjectId().toString(), 1).expect(404);
  await move(record, other.days[0]._id.toString(), 1).expect(404);
  assert.deepEqual(await model.findById(record._id).lean(), before);
});

for (const role of Object.values(UserRole)) {
  test(`rejects non-owner ${role} without altering the document`, async () => {
    const record = await trip(); const before = await model.findById(record._id).lean();
    assert.notEqual(otherId.toString(), record.ownerId.toString());
    assert.equal(record.ownerId.toString(), ownerId.toString());
    await move(record, record.days[0]._id.toString(), 3, `other:${role}`).expect(404);
    assert.deepEqual(await model.findById(record._id).lean(), before);
  });
}

test('authenticates the cookie identity rather than an Authorization header', async () => {
  const record = await trip();
  const endpoint = `/api/itineraries/${record.id}/days/reorder`;
  const body = { dayId: record.days[0]._id.toString(), position: 3 };
  // A different header does not replace the browser's existing owner cookie.
  await request(app.getHttpServer()).patch(endpoint).set('Cookie', 'access_token=owner')
    .set('Authorization', `Bearer other:${UserRole.RegisteredUser}`).send(body).expect(200);
  const before = await model.findById(record._id).lean();
  await request(app.getHttpServer()).patch(endpoint).set('Cookie', `access_token=other:${UserRole.RegisteredUser}`)
    .set('Authorization', 'Bearer owner').send(body).expect(404);
  assert.deepEqual(await model.findById(record._id).lean(), before);
  await request(app.getHttpServer()).patch(endpoint).set('Authorization', 'Bearer owner').send(body).expect(401);
});

test('requires authentication and rejects missing fields and ownership injection', async () => {
  const record = await trip();
  await move(record, record.days[0]._id.toString(), 2, '').expect(401);
  for (const body of [{}, { dayId: record.days[0]._id.toString() }, { position: 2 },
    { dayId: record.days[0]._id.toString(), position: 2, ownerId: otherId.toString() }]) {
    await request(app.getHttpServer()).patch(`/api/itineraries/${record.id}/days/reorder`)
      .set('Cookie', 'access_token=owner').send(body).expect(400);
  }
});

test('supports a one-day itinerary and rejects an empty itinerary', async () => {
  const record = await trip(1);
  await move(record, record.days[0]._id.toString(), 1).expect(200);
  await move(await trip(0), new mongoose.Types.ObjectId().toString(), 1).expect(404);
});

test('supports the last valid position in a 60-day itinerary without losing or duplicating days', async () => {
  const record = await trip(60);
  const response = await move(record, record.days[0]._id.toString(), 60).expect(200);
  assert.equal(response.body.numberOfDays, 60);
  assert.equal(response.body.days[59]._id, record.days[0]._id.toString());
  assert.equal(new Set(response.body.days.map((day) => day._id)).size, 60);
  assert.deepEqual(response.body.days.map((day) => day.dayNumber), Array.from({ length: 60 }, (_, index) => index + 1));
});

test('later start-date edits recalculate dates and group boundaries without undoing the order', async () => {
  const record = await trip();
  const result = await move(record, record.days[0]._id.toString(), 4).expect(200);
  await request(app.getHttpServer()).patch(`/api/itineraries/${record.id}`).set('Cookie', 'access_token=owner')
    .send({ startDate: '2026-12-31' }).expect(200);
  const detail = await request(app.getHttpServer()).get(`/api/itineraries/${record.id}`).set('Cookie', 'access_token=owner').expect(200);
  assert.deepEqual(detail.body.days.map((day) => day._id), result.body.days.map((day) => day._id));
  assert.deepEqual(detail.body.days.map((day) => day.date), ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
  assert.equal(detail.body.cityGroups[0].startDate, '2026-12-31');
});

test('rejects missing and malformed itinerary identifiers', async () => {
  const record = await trip();
  await move({ id: 'invalid' }, record.days[0]._id.toString(), 2).expect(404);
  await move({ id: new mongoose.Types.ObjectId().toString() }, record.days[0]._id.toString(), 2).expect(404);
});

test('merges adjacent visits but keeps non-consecutive visits separate', () => {
  const days = ['cairo', 'dubai', 'cairo', 'cairo'].map((cityId) => ({ _id: new mongoose.Types.ObjectId(), cityId, notes: '' }));
  const groups = groupConsecutiveItineraryDays(new Date('2026-12-31'), days);
  assert.deepEqual(groups.map((group) => [group.cityId, group.numberOfDays]), [['cairo', 1], ['dubai', 1], ['cairo', 2]]);
  assert.deepEqual(groups.map((group) => [group.startDate, group.endDate]), [['2026-12-31', '2026-12-31'], ['2027-01-01', '2027-01-01'], ['2027-01-02', '2027-01-03']]);
  assert.deepEqual(groupConsecutiveItineraryDays(new Date(), []), []);
});

async function injectBeforeWrite(action, run) {
  const original = model.findOneAndUpdate;
  model.findOneAndUpdate = function (...args) {
    return { lean: () => ({ exec: async () => {
      await action();
      return original.apply(model, args).lean().exec();
    } }) };
  };
  try { await run(); } finally { model.findOneAndUpdate = original; }
}

test('rejects a stale sequence after an intervening append without losing the new day', async () => {
  const record = await trip(); const addedId = new mongoose.Types.ObjectId();
  await injectBeforeWrite(
    () => model.updateOne({ _id: record._id }, { $push: { days: { _id: addedId, cityId: 'cairo', notes: 'Concurrent append' } } }),
    () => move(record, record.days[0]._id.toString(), 3).expect(409),
  );
  const stored = await model.findById(record._id).lean();
  assert.deepEqual(stored.days.map((day) => day._id.toString()), [...record.days.map((day) => day._id.toString()), addedId.toString()]);
});

test('preserves a concurrent notes edit while moving the same current stored day object', async () => {
  const record = await trip();
  await injectBeforeWrite(
    () => model.updateOne({ _id: record._id }, { $set: { 'days.0.notes': 'Concurrent edit' } }),
    async () => {
      const result = await move(record, record.days[0]._id.toString(), 4).expect(200);
      assert.equal(result.body.days[3].notes, 'Concurrent edit');
      assert.equal((await model.findById(record._id)).days[3].notes, 'Concurrent edit');
    },
  );
});

test('rejects an intervening reorder rather than overwriting the other order', async () => {
  const record = await trip();
  const reversed = record.days.map((day) => day.toObject()).reverse();
  await injectBeforeWrite(
    () => model.updateOne({ _id: record._id }, { $set: { days: reversed } }),
    () => move(record, record.days[0]._id.toString(), 2).expect(409),
  );
  const persisted = await model.findById(record._id).lean();
  assert.deepEqual(persisted.days.map((day) => day._id.toString()), reversed.map((day) => day._id.toString()));
});
