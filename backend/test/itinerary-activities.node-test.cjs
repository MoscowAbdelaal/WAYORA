// Compile first: npm run build; node --test test/itinerary-activities.node-test.cjs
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
const { Attraction, AttractionSchema } = require('../dist/common/reference/attraction.schema');
const { ItinerariesService } = require('../dist/itineraries/itineraries.service');
const { ItinerariesController } = require('../dist/itineraries/itineraries.controller');
const { ItineraryActivitiesService } = require('../dist/itineraries/itinerary-activities.service');
const { ItineraryActivitiesController } = require('../dist/itineraries/itinerary-activities.controller');
const { ItineraryCityGroupingService } = require('../dist/itineraries/itinerary-city-grouping.service');
const { AuthorizationModule } = require('../dist/modules/authorization/authorization.module');
const { AccessTokenGuard } = require('../dist/modules/auth/access-token.guard');
const { AuthSessionService } = require('../dist/modules/auth/auth-session.service');
const { UserRole } = require('../dist/modules/auth/schemas/user.schema');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { CreateItineraryActivityDto } = require('../dist/itineraries/dto/itinerary-activity.dto');

const ownerId = new mongoose.Types.ObjectId(), otherId = new mongoose.Types.ObjectId();
let mongo, connection, model, attractions, app;
before(async () => {
  mongo = await MongoMemoryServer.create();
  connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn10-isolated-test' }).asPromise();
  model = connection.model(Itinerary.name, ItinerarySchema);
  const countries = connection.model(Country.name, CountrySchema), cities = connection.model(City.name, CitySchema);
  attractions = connection.model(Attraction.name, AttractionSchema);
  await countries.create({ code: 'EG', name: 'Egypt', currency: 'EGP' });
  await cities.create(['cairo', 'alexandria'].map((city_id) => ({ city_id, name: city_id, country_code: 'EG' })));
  await attractions.create([{ attraction_id: 'att-cairo', name: 'Canonical attraction', city_id: 'cairo' },
    { attraction_id: 'att-alex', name: 'Other canonical attraction', city_id: 'alexandria' }]);
  const fixture = await Test.createTestingModule({
    imports: [AuthorizationModule], controllers: [ItinerariesController, ItineraryActivitiesController],
    providers: [ItinerariesService, ItineraryCityGroupingService, ItineraryActivitiesService, AccessTokenGuard,
      { provide: getModelToken(Itinerary.name), useValue: model },
      { provide: getModelToken(Country.name), useValue: countries },
      { provide: getModelToken(City.name), useValue: cities },
      { provide: getModelToken(Attraction.name), useValue: attractions },
      { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token) => {
        if (!['owner', 'forced'].includes(token) && !Object.values(UserRole).includes(token)) throw new UnauthorizedException();
        return { id: (['owner', 'forced'].includes(token) ? ownerId : otherId).toString(), name: token, email: 'test@example.com',
          role: ['owner', 'forced'].includes(token) ? UserRole.RegisteredUser : token, mustChangePassword: token === 'forced' };
      } } },
    ],
  }).compile();
  app = fixture.createNestApplication(); app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true,
    transformOptions: { enableImplicitConversion: true } }));
  await app.init();
});
beforeEach(async () => { await model.deleteMany({}); }); // Only this fresh temporary MongoDB.
after(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });
function call(method, path, cookie = 'owner') {
  const req = request(app.getHttpServer())[method](`/api${path}`);
  return cookie ? req.set('Cookie', `access_token=${encodeURIComponent(cookie)}`) : req;
}
async function trip() {
  return model.create({ title: 'Activity acceptance', ownerId, countries: ['EG'], startDate: '2028-02-28',
    days: [{ cityId: 'cairo', notes: 'First' }, { cityId: 'alexandria', notes: 'Second' }] });
}
function path(record, dayId = record.days[0]._id) { return `/itineraries/${record.id}/days/${dayId}/activities`; }
function reorderPath(record) { return `/itineraries/${record.id}/activities/reorder`; }
function moveActivity(record, dayId, activityId, position, cookie = 'owner') {
  return call('patch', reorderPath(record), cookie).send({ dayId, activityId, position });
}
async function add(record, body = { name: 'Custom visit' }) {
  if (body.cost != null) body = { costCurrency: 'EGP', ...body };
  return (await call('post', path(record)).send(body).expect(201)).body;
}

test('unit: decimal amounts validate strictly, including non-JSON NaN/Infinity', () => {
  for (const cost of [-1, 0.001, '12.50', true, NaN, Infinity, 1000000000]) {
    const dto = plainToInstance(CreateItineraryActivityDto, { name: 'Visit', cost }, { enableImplicitConversion: true });
    assert.ok(validateSync(dto).some((error) => error.property === 'cost'));
  }
  for (const cost of [undefined, null, 0, 0.01, 12.5, 999999999.99]) {
    assert.deepEqual(validateSync(plainToInstance(CreateItineraryActivityDto, { name: 'Visit', cost })), []);
  }
});
test('custom activity CRUD works without time, cost or an attraction', async () => {
  const record = await trip(); const activity = await add(record);
  assert.equal(activity.name, 'Custom visit'); assert.equal(activity.description, '');
  assert.ok(mongoose.Types.ObjectId.isValid(activity._id)); assert.equal(Object.hasOwn(activity, 'cost'), false);
  const updated = await call('patch', `/activities/${activity._id}`).send({ name: 'Edited', description: '$literal text', time: '09:30', cost: 12.50, costCurrency: 'EGP' }).expect(200);
  assert.equal(updated.body._id, activity._id); assert.equal(updated.body.description, '$literal text'); assert.equal(updated.body.cost, 12.5);
  const detail = await call('get', `/itineraries/${record.id}`).expect(200);
  assert.deepEqual(detail.body.days[0].activities[0], updated.body);
  const stored = await model.findById(record._id).lean();
  assert.equal(stored.days[0].activities[0].cost._bsontype, 'Decimal128');
  assert.equal(stored.days[0].activities[0].cost.toString(), '12.5');
  await call('delete', `/activities/${activity._id}`).expect(200, { deleted: true });
  await call('delete', `/activities/${activity._id}`).expect(404);
  assert.deepEqual((await model.findById(record._id)).days[0].activities, []);
});
test('canonical attraction links preserve the stable reference, without copying display data', async () => {
  const record = await trip(); const activity = await add(record, { name: 'My visit', attractionId: 'att-cairo', cost: 0, time: '00:00' });
  assert.equal(activity.attractionId, 'att-cairo'); assert.equal(activity.cost, 0);
  const stored = (await model.findById(record._id).lean()).days[0].activities[0];
  assert.equal(stored.attractionId, 'att-cairo'); assert.equal(Object.hasOwn(stored, 'city_id'), false);
  assert.equal(stored.name, 'My visit');
  const clear = await call('patch', `/activities/${activity._id}`).send({ attractionId: null, time: null, cost: null }).expect(200);
  assert.equal(clear.body.attractionId, null); assert.equal(clear.body.time, null); assert.equal(clear.body.cost, null);
  await call('patch', `/itineraries/${record.id}/days/${record.days[0]._id}`).send({ cityId: 'alexandria' }).expect(200);
});
for (const body of [{}, { name: '' }, { name: '   ' }, { name: null }, { name: 1 }, { name: 'x'.repeat(101) },
  { name: 'Visit', description: 1 }, { name: 'Visit', description: null }, { name: 'Visit', description: 'x'.repeat(2001) },
  { name: 'Visit', time: '24:00' }, { name: 'Visit', time: '09:60' }, { name: 'Visit', time: '9:30' }, { name: 'Visit', time: 930 },
  { name: 'Visit', cost: -1 }, { name: 'Visit', cost: 0.001 }, { name: 'Visit', cost: '12.5' }, { name: 'Visit', cost: true },
  { name: 'Visit', cost: 1000000000 }, { name: 'Visit', ownerId: otherId.toString() }, { name: 'Visit', dayId: otherId.toString() }]) {
  test(`rejects invalid create payload ${JSON.stringify(body).slice(0, 100)} without writes`, async () => {
    const record = await trip(), before = await model.findById(record._id).lean();
    await call('post', path(record)).send(body).expect(400);
    assert.deepEqual(await model.findById(record._id).lean(), before);
  });
}
test('invalid updates and empty updates are rejected without modifying the activity', async () => {
  const record = await trip(); const activity = await add(record); const before = await model.findById(record._id).lean();
  for (const body of [{}, { name: null }, { cost: '1' }, { cost: -1 }, { cost: 0.001 }, { time: 'bad' }, { attractionId: '' }, { itineraryId: record.id }]) {
    await call('patch', `/activities/${activity._id}`).send(body).expect(400);
  }
  assert.deepEqual(await model.findById(record._id).lean(), before);
});
test('unknown, display-name and wrong-city attraction links are rejected for create and edit', async () => {
  const record = await trip(); const activity = await add(record); const before = await model.findById(record._id).lean();
  for (const attractionId of ['unknown', 'Canonical attraction', 'att-alex']) {
    await call('post', path(record)).send({ name: 'Visit', attractionId }).expect(400);
    await call('patch', `/activities/${activity._id}`).send({ attractionId }).expect(400);
  }
  assert.deepEqual(await model.findById(record._id).lean(), before);
});
test('activities cannot be attached to nonexistent or unrelated days/itineraries', async () => {
  const record = await trip(), another = await trip(); const before = await model.findById(record._id).lean();
  for (const target of [path(record, new mongoose.Types.ObjectId()), path(record, another.days[0]._id),
    `/itineraries/${new mongoose.Types.ObjectId()}/days/${record.days[0]._id}/activities`, path(record, 'bad')]) {
    await call('post', target).send({ name: 'Visit' }).expect(404);
  }
  for (const id of ['bad', new mongoose.Types.ObjectId().toString()]) {
    await call('patch', `/activities/${id}`).send({ name: 'Edit' }).expect(404);
    await call('delete', `/activities/${id}`).expect(404);
  }
  assert.deepEqual(await model.findById(record._id).lean(), before);
});
for (const role of Object.values(UserRole)) {
  test(`distinct non-owner ${role} cannot create/edit/delete even on a Public itinerary`, async () => {
    const record = await trip(); const activity = await add(record);
    assert.notEqual(otherId.toString(), ownerId.toString());
    for (const visibility of ['Private', 'Public']) {
      await model.updateOne({ _id: record._id }, { $set: { visibility } });
      const before = await model.findById(record._id).lean();
      await call('post', path(record), role).send({ name: 'No' }).expect(404);
      await call('patch', `/activities/${activity._id}`, role).send({ name: 'No' }).expect(404);
      await call('delete', `/activities/${activity._id}`, role).expect(404);
      assert.deepEqual(await model.findById(record._id).lean(), before);
    }
  });
}
test('missing/invalid authentication and forced-password sessions cannot modify activities', async () => {
  const record = await trip(); const activity = await add(record); const before = await model.findById(record._id).lean();
  for (const [cookie, status] of [['', 401], ['invalid', 401], ['forced', 403]]) {
    await call('post', path(record), cookie).send({ name: 'No' }).expect(status);
    await call('patch', `/activities/${activity._id}`, cookie).send({ name: 'No' }).expect(status);
    await call('delete', `/activities/${activity._id}`, cookie).expect(status);
  }
  assert.deepEqual(await model.findById(record._id).lean(), before);
});
test('linked attraction prevents a day city change until explicitly unlinked', async () => {
  const record = await trip(); const activity = await add(record, { name: 'Visit', attractionId: 'att-cairo' });
  const before = await model.findById(record._id).lean();
  await call('patch', `/itineraries/${record.id}/days/${record.days[0]._id}`).send({ cityId: 'alexandria' }).expect(400);
  assert.deepEqual(await model.findById(record._id).lean(), before);
  await call('patch', `/activities/${activity._id}`).send({ attractionId: null }).expect(200);
  await call('patch', `/itineraries/${record.id}/days/${record.days[0]._id}`).send({ cityId: 'alexandria' }).expect(200);
});
test('reordering preserves activity IDs/costs; deleting a day removes its activities without orphans', async () => {
  const record = await trip(); const activity = await add(record, { name: 'Visit', cost: 0.10 });
  const reorder = await call('patch', `/itineraries/${record.id}/days/reorder`).send({ dayId: record.days[0]._id.toString(), position: 2 }).expect(200);
  assert.equal(reorder.body.days[1].activities[0]._id, activity._id); assert.equal(reorder.body.days[1].activities[0].cost, 0.1);
  await call('delete', `/itineraries/${record.id}/days/${record.days[0]._id}`).send({ confirm: true }).expect(200);
  await call('patch', `/activities/${activity._id}`).send({ name: 'Gone' }).expect(404);
});
async function injectBeforeWrite(action, run) {
  const original = model.findOneAndUpdate;
  model.findOneAndUpdate = function (...args) { return { lean: () => ({ exec: async () => {
    await action(); return original.apply(model, args).lean().exec();
  } }) }; };
  try { await run(); } finally { model.findOneAndUpdate = original; }
}
test('concurrent city change rejects attraction creation rather than storing a mismatched link', async () => {
  const record = await trip();
  await injectBeforeWrite(() => model.updateOne({ _id: record._id }, { $set: { 'days.0.cityId': 'alexandria' } }),
    () => call('post', path(record)).send({ name: 'Visit', attractionId: 'att-cairo' }).expect(409));
  assert.deepEqual((await model.findById(record._id)).days[0].activities, []);
});
test('concurrent attraction append prevents a city change checked against an earlier empty day', async () => {
  const record = await trip();
  await injectBeforeWrite(() => model.updateOne({ _id: record._id }, { $push: {
    'days.0.activities': { _id: new mongoose.Types.ObjectId(), name: 'Concurrent', attractionId: 'att-cairo' },
  } }), () => call('patch', `/itineraries/${record.id}/days/${record.days[0]._id}`).send({ cityId: 'alexandria' }).expect(409));
  assert.equal((await model.findById(record._id)).days[0].cityId, 'cairo');
});
test('atomic activity edits preserve other concurrently added activities', async () => {
  const record = await trip(); const activity = await add(record); const newId = new mongoose.Types.ObjectId();
  await injectBeforeWrite(() => model.updateOne({ _id: record._id }, { $push: {
    'days.0.activities': { _id: newId, name: 'Concurrent' },
  } }), () => call('patch', `/activities/${activity._id}`).send({ name: 'Changed' }).expect(200));
  const stored = await model.findById(record._id).lean();
  assert.deepEqual(stored.days[0].activities.map((item) => item._id.toString()), [activity._id, newId.toString()]);
});
test('activity reorder moves stable records, preserves content, and persists the resulting order', async () => {
  const record = await trip();
  const first = await add(record, { name: 'First', description: 'Keep this note' });
  const second = await add(record, { name: 'Second', time: '09:30' });
  const third = await add(record, { name: 'Third', cost: 8, costCurrency: 'EGP' });
  const response = await moveActivity(record, record.days[0]._id.toString(), second._id, 1).expect(200);
  assert.deepEqual(response.body.activities.map((item) => item._id), [second._id, first._id, third._id]);
  assert.equal(response.body.activities[1].description, 'Keep this note');
  assert.equal(response.body.activities[0].time, '09:30');
  assert.equal(response.body.activities[2].cost, 8);
  const detail = await call('get', `/itineraries/${record.id}`).expect(200);
  assert.deepEqual(detail.body.days[0].activities.map((item) => item._id), [second._id, first._id, third._id]);
  assert.equal((await model.findById(record._id).lean()).days[0].activities[2].name, 'Third');
});
test('activity reorder rejects invalid positions and activities outside the selected day', async () => {
  const record = await trip();
  const activity = await add(record, { name: 'One' });
  await moveActivity(record, record.days[0]._id.toString(), activity._id, 0).expect(400);
  await moveActivity(record, record.days[0]._id.toString(), activity._id, 2).expect(400);
  await moveActivity(record, record.days[1]._id.toString(), activity._id, 1).expect(404);
  await moveActivity(record, record.days[0]._id.toString(), new mongoose.Types.ObjectId().toString(), 1).expect(404);
  await moveActivity(record, 'bad', activity._id, 1).expect(400);
  await call('patch', reorderPath(record)).send({ dayId: record.days[0]._id.toString(), activityId: activity._id, position: 1, extra: true }).expect(400);
});
test('activity reorder enforces authentication, forced-password restriction, and owner-only access', async () => {
  const record = await trip();
  const activity = await add(record, { name: 'Owned' });
  const dayId = record.days[0]._id.toString();
  await moveActivity(record, dayId, activity._id, 1, '').expect(401);
  await moveActivity(record, dayId, activity._id, 1, 'forced').expect(403);
  await moveActivity(record, dayId, activity._id, 1, UserRole.Administrator).expect(404);
});
test('activity reorder detects an activity added after it read the current order', async () => {
  const record = await trip();
  const first = await add(record, { name: 'First' });
  const second = await add(record, { name: 'Second' });
  const appendedId = new mongoose.Types.ObjectId();
  await injectBeforeWrite(() => model.updateOne({ _id: record._id }, { $push: {
    'days.0.activities': { _id: appendedId, name: 'Concurrent addition' },
  } }), () => moveActivity(record, record.days[0]._id.toString(), second._id, 1).expect(409));
  assert.deepEqual((await model.findById(record._id).lean()).days[0].activities.map((item) => item._id.toString()), [first._id, second._id, appendedId.toString()]);
});
test('OpenAPI documents activity routes, decimal cost and canonical attraction link', () => {
  const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build());
  assert.ok(doc.paths['/api/itineraries/{id}/days/{dayId}/activities'].post);
  assert.ok(doc.paths['/api/activities/{id}'].patch); assert.ok(doc.paths['/api/activities/{id}'].delete);
  assert.ok(doc.paths['/api/itineraries/{id}/activities/reorder'].patch);
  const props = doc.components.schemas.CreateItineraryActivityDto.properties;
  assert.equal(props.cost.type, 'number'); assert.equal(props.cost.multipleOf, 0.01);
  assert.equal(props.attractionId.type, 'string');
});
