// Compile first: npm run build; node --test test/transport-costs.node-test.cjs
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { Test } = require('@nestjs/testing');
const { ValidationPipe, UnauthorizedException } = require('@nestjs/common');
const { getModelToken } = require('@nestjs/mongoose');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const request = require('supertest');
const { plainToInstance } = require('class-transformer');
const { validateSync } = require('class-validator');
const { Itinerary, ItinerarySchema } = require('../dist/itineraries/schemas/itinerary.schema');
const { Country, CountrySchema } = require('../dist/common/reference/country.schema');
const { City, CitySchema } = require('../dist/common/reference/city.schema');
const { ItinerariesService } = require('../dist/itineraries/itineraries.service');
const { ItinerariesController } = require('../dist/itineraries/itineraries.controller');
const { ItineraryCityGroupingService } = require('../dist/itineraries/itinerary-city-grouping.service');
const { TransportCostsService } = require('../dist/itineraries/transport-costs.service');
const { TransportCostsController } = require('../dist/itineraries/transport-costs.controller');
const { CreateTransportCostDto } = require('../dist/itineraries/dto/transport-cost.dto');
const { AuthorizationModule } = require('../dist/modules/authorization/authorization.module');
const { AccessTokenGuard } = require('../dist/modules/auth/access-token.guard');
const { AuthSessionService } = require('../dist/modules/auth/auth-session.service');
const { UserRole } = require('../dist/modules/auth/schemas/user.schema');

const ownerId = new mongoose.Types.ObjectId(), otherId = new mongoose.Types.ObjectId();
let mongo, connection, model, countries, cities, app;
before(async () => {
  mongo = await MongoMemoryServer.create();
  connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn16-isolated-test' }).asPromise();
  model = connection.model(Itinerary.name, ItinerarySchema);
  countries = connection.model(Country.name, CountrySchema); cities = connection.model(City.name, CitySchema);
  await countries.create([{ code: 'EG', name: 'Egypt', currency: 'EGP' }, { code: 'GB', name: 'United Kingdom', currency: 'GBP' }]);
  await cities.create([{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, { city_id: 'alexandria', name: 'Alexandria', country_code: 'EG' },
    { city_id: 'london', name: 'London', country_code: 'GB' }, { city_id: 'orphan', name: 'Missing country', country_code: 'ZZ' }]);
  const fixture = await Test.createTestingModule({
    imports: [AuthorizationModule], controllers: [ItinerariesController, TransportCostsController],
    providers: [ItinerariesService, ItineraryCityGroupingService, TransportCostsService, AccessTokenGuard,
      { provide: getModelToken(Itinerary.name), useValue: model },
      { provide: getModelToken(Country.name), useValue: countries },
      { provide: getModelToken(City.name), useValue: cities },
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
beforeEach(async () => { await model.deleteMany({}); }); // Only this fresh generated local MongoDB.
after(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });
function call(method, path, cookie = 'owner') {
  const req = request(app.getHttpServer())[method](`/api${path}`);
  return cookie ? req.set('Cookie', `access_token=${encodeURIComponent(cookie)}`) : req;
}
async function trip() { return model.create({ title: 'Transport acceptance', ownerId, countries: ['EG'], startDate: '2028-02-28',
  days: [{ cityId: 'cairo', notes: '' }, { cityId: 'alexandria', notes: '' }] }); }
function body(record, extra = {}) { return { mode: 'Train', fromCityId: 'cairo', toCityId: 'alexandria', amount: 125.50,
  currency: 'EGP', dayId: record.days[0]._id.toString(), ...extra }; }
async function add(record, extra = {}) {
  return (await call('post', `/itineraries/${record.id}/transport-costs`).send(body(record, extra)).expect(201)).body;
}
test('unit: required fields and strict decimal amount rules reject invalid data', () => {
  const input = body({ days: [{ _id: new mongoose.Types.ObjectId() }] });
  for (const key of Object.keys(input)) {
    const missing = { ...input }; delete missing[key];
    assert.ok(validateSync(plainToInstance(CreateTransportCostDto, missing)).some((error) => error.property === key));
  }
  for (const amount of [-1, NaN, Infinity, '12.5', true, 0.001, 1000000000]) {
    assert.ok(validateSync(plainToInstance(CreateTransportCostDto, { ...input, amount }, { enableImplicitConversion: true })).some((error) => error.property === 'amount'));
  }
  for (const amount of [0, 0.01, 125.5, 999999999.99]) {
    assert.deepEqual(validateSync(plainToInstance(CreateTransportCostDto, { ...input, amount })), []);
  }
});
test('owner CRUD persists exact original decimal/currency and reads through list/detail', async () => {
  const record = await trip(); const entry = await add(record, { currency: ' gbp ' });
  assert.equal(entry.amount, 125.5); assert.equal(entry.currency, 'GBP'); assert.equal(entry.dayId, record.days[0]._id.toString());
  const stored = (await model.findById(record._id).lean()).transportCosts[0];
  assert.equal(stored.amount._bsontype, 'Decimal128'); assert.equal(stored.amount.toString(), '125.5');
  assert.equal(Object.hasOwn(stored, 'fromCityName'), false);
  const updated = await call('patch', `/transport-costs/${entry._id}`).send({ mode: 'Bus', amount: 75.25, currency: 'EGP' }).expect(200);
  assert.equal(updated.body._id, entry._id); assert.equal(updated.body.amount, 75.25);
  await call('get', `/itineraries/${record.id}/transport-costs`).expect(200, { items: [updated.body] });
  const detail = await call('get', `/itineraries/${record.id}`).expect(200); assert.deepEqual(detail.body.transportCosts, [updated.body]);
  const list = await call('get', '/itineraries').expect(200); assert.deepEqual(list.body.items[0].transportCosts, [updated.body]);
  await call('delete', `/transport-costs/${entry._id}`).expect(200, { deleted: true });
  await call('get', `/itineraries/${record.id}/transport-costs`).expect(200, { items: [] });
  await call('delete', `/transport-costs/${entry._id}`).expect(404);
});
test('zero cost and currency independent of both city countries are valid', async () => {
  const record = await trip(); const entry = await add(record, { amount: 0, currency: 'GBP' });
  assert.equal(entry.amount, 0); assert.equal(entry.currency, 'GBP');
  assert.equal(entry.fromCityId, 'cairo'); assert.equal(entry.toCityId, 'alexandria');
});
test('equal canonical origin and destination cities are valid under ITN-16', async () => {
  const record = await trip(); const entry = await add(record, { fromCityId: 'cairo', toCityId: 'cairo' });
  assert.equal(entry.fromCityId, 'cairo'); assert.equal(entry.toCityId, 'cairo');
  assert.equal((await model.findById(record._id).lean()).transportCosts.length, 1);
});
for (const [key, value] of [['mode', ' '], ['mode', 1], ['mode', 'x'.repeat(51)], ['fromCityId', null], ['fromCityId', 1],
  ['fromCityId', 'Cairo'], ['fromCityId', 'unknown'], ['toCityId', 'unknown'], ['fromCityId', 'orphan'], ['toCityId', 'orphan'],
  ['amount', -0.01], ['amount', '12.50'], ['amount', true], ['amount', null], ['amount', 0.001], ['amount', 1000000000],
  ['currency', null], ['currency', 'XXX'], ['currency', 'Egyptian pound'], ['dayId', 'bad'], ['dayId', null],
  ['ownerId', otherId.toString()], ['itineraryId', new mongoose.Types.ObjectId().toString()]]) {
  test(`invalid create ${key}=${JSON.stringify(value).slice(0, 60)} is rejected without writes`, async () => {
    const record = await trip(); const before = await model.findById(record._id).lean();
    await call('post', `/itineraries/${record.id}/transport-costs`).send(body(record, { [key]: value })).expect(400);
    assert.deepEqual(await model.findById(record._id).lean(), before);
  });
}
test('legacy itinerary without a stored days field returns 400 without writes', async () => {
  const record = await trip();
  await model.collection.updateOne({ _id: record._id }, { $unset: { days: '' } });
  const before = await model.collection.findOne({ _id: record._id });
  assert.equal(Object.hasOwn(before, 'days'), false);
  const response = await call('post', `/itineraries/${record.id}/transport-costs`).send(body(record)).expect(400);
  assert.equal(response.body.message, 'dayId must belong to this itinerary');
  assert.deepEqual(await model.collection.findOne({ _id: record._id }), before);
});

test('HTTP missing required fields are rejected', async () => {
  const record = await trip();
  for (const key of Object.keys(body(record))) {
    const input = body(record); delete input[key];
    await call('post', `/itineraries/${record.id}/transport-costs`).send(input).expect(400);
  }
  assert.deepEqual((await model.findById(record._id)).transportCosts, []);
});
test('update validates merged fields and rejects empty/null/invalid references without writes', async () => {
  const record = await trip(); const entry = await add(record); const before = await model.findById(record._id).lean();
  for (const input of [{}, { mode: null }, { amount: null }, { amount: -1 }, { amount: '1' }, { fromCityId: 'orphan' },
    { toCityId: 'Alexandria' }, { currency: 'XXX' }, { dayId: new mongoose.Types.ObjectId().toString() }, { itineraryId: record.id }]) {
    await call('patch', `/transport-costs/${entry._id}`).send(input).expect(400);
  }
  assert.deepEqual(await model.findById(record._id).lean(), before);
});
test('unknown or foreign day association cannot cross itinerary boundaries on create/edit', async () => {
  const record = await trip(), other = await trip(); const entry = await add(record);
  for (const dayId of [new mongoose.Types.ObjectId().toString(), other.days[0]._id.toString()]) {
    await call('post', `/itineraries/${record.id}/transport-costs`).send(body(record, { dayId })).expect(400);
    await call('patch', `/transport-costs/${entry._id}`).send({ dayId }).expect(400);
  }
  assert.equal((await model.findById(other._id)).transportCosts.length, 0);
  assert.equal((await model.findById(record._id)).transportCosts.length, 1);
});
test('entry can move to another valid day only inside the same itinerary; city edits retain original currency', async () => {
  const record = await trip(); const entry = await add(record, { currency: 'GBP' });
  const updated = await call('patch', `/transport-costs/${entry._id}`).send({ dayId: record.days[1]._id.toString(), toCityId: 'london' }).expect(200);
  assert.equal(updated.body.dayId, record.days[1]._id.toString()); assert.equal(updated.body.toCityId, 'london');
  assert.equal(updated.body.amount, 125.5); assert.equal(updated.body.currency, 'GBP');
});
test('missing/malformed itinerary and transport entry identifiers return 404', async () => {
  for (const id of ['bad', new mongoose.Types.ObjectId().toString()]) {
    const record = await trip();
    await call('post', `/itineraries/${id}/transport-costs`).send(body(record)).expect(404);
    await call('get', `/itineraries/${id}/transport-costs`).expect(404);
    await call('patch', `/transport-costs/${id}`).send({ mode: 'Bus' }).expect(404);
    await call('delete', `/transport-costs/${id}`).expect(404);
  }
});
for (const role of Object.values(UserRole)) {
  test(`distinct ${role} cannot list/create/edit/delete another user's transport costs`, async () => {
    const record = await trip(); const entry = await add(record); assert.notEqual(ownerId.toString(), otherId.toString());
    for (const visibility of ['Private', 'Public']) {
      await model.updateOne({ _id: record._id }, { $set: { visibility } }); const before = await model.findById(record._id).lean();
      await call('get', `/itineraries/${record.id}/transport-costs`, role).expect(404);
      await call('post', `/itineraries/${record.id}/transport-costs`, role).send(body(record)).expect(404);
      await call('patch', `/transport-costs/${entry._id}`, role).send({ amount: 1 }).expect(404);
      await call('delete', `/transport-costs/${entry._id}`, role).expect(404);
      assert.deepEqual(await model.findById(record._id).lean(), before);
    }
  });
}
test('unauthenticated/invalid sessions and forced-password users cannot mutate costs', async () => {
  const record = await trip(); const entry = await add(record); const before = await model.findById(record._id).lean();
  for (const [cookie, status] of [['', 401], ['invalid', 401], ['forced', 403]]) {
    await call('post', `/itineraries/${record.id}/transport-costs`, cookie).send(body(record)).expect(status);
    await call('patch', `/transport-costs/${entry._id}`, cookie).send({ mode: 'Bus' }).expect(status);
    await call('delete', `/transport-costs/${entry._id}`, cookie).expect(status);
  }
  assert.deepEqual(await model.findById(record._id).lean(), before);
});
test('reorder preserves stable entry/day association and day deletion removes only affected costs atomically', async () => {
  const record = await trip(); const first = await add(record); const second = await add(record, { dayId: record.days[1]._id.toString(), amount: 5 });
  const reordered = await call('patch', `/itineraries/${record.id}/days/reorder`).send({ dayId: record.days[0]._id.toString(), position: 2 }).expect(200);
  assert.deepEqual(reordered.body.transportCosts, [first, second]);
  const deleted = await call('delete', `/itineraries/${record.id}/days/${record.days[0]._id}`).send({ confirm: true }).expect(200);
  assert.deepEqual(deleted.body.transportCosts, [second]);
  await call('patch', `/transport-costs/${first._id}`).send({ amount: 1 }).expect(404);
});
async function injectBeforeWrite(action, run) {
  const original = model.findOneAndUpdate;
  model.findOneAndUpdate = function (...args) { return { lean: () => ({ exec: async () => {
    await action(); return original.apply(model, args).lean().exec();
  } }) }; };
  try { await run(); } finally { model.findOneAndUpdate = original; }
}
test('concurrent target-day deletion rejects creation without storing a dangling day reference', async () => {
  const record = await trip();
  await injectBeforeWrite(() => model.updateOne({ _id: record._id }, { $pull: { days: { _id: record.days[0]._id } } }),
    () => call('post', `/itineraries/${record.id}/transport-costs`).send(body(record)).expect(409));
  assert.deepEqual((await model.findById(record._id)).transportCosts, []);
});
test('concurrent append is retained while editing another entry', async () => {
  const record = await trip(); const entry = await add(record); const concurrentId = new mongoose.Types.ObjectId();
  await injectBeforeWrite(() => model.updateOne({ _id: record._id }, { $push: { transportCosts: { _id: concurrentId,
    ...body(record), dayId: record.days[0]._id, amount: mongoose.Types.Decimal128.fromString('0.20') } } }),
  () => call('patch', `/transport-costs/${entry._id}`).send({ mode: 'Bus' }).expect(200));
  assert.deepEqual((await model.findById(record._id)).transportCosts.map((item) => item._id.toString()), [entry._id, concurrentId.toString()]);
});
test('stale update rejects an intervening edit rather than clobbering it', async () => {
  const record = await trip(); const entry = await add(record);
  await injectBeforeWrite(() => model.updateOne({ _id: record._id, 'transportCosts._id': entry._id }, { $set: { 'transportCosts.$.mode': 'Concurrent mode' } }),
    () => call('patch', `/transport-costs/${entry._id}`).send({ amount: 5 }).expect(409));
  assert.equal((await model.findById(record._id)).transportCosts[0].mode, 'Concurrent mode');
});
test('missing reference persistence fails closed before writing', async () => {
  const record = await trip(); const service = new TransportCostsService(model);
  await assert.rejects(() => service.create(record.id, { id: ownerId.toString() }, body(record)), /reference data is unavailable/);
  assert.equal((await model.findById(record._id)).transportCosts.length, 0);
});
test('OpenAPI documents strict decimal cost, day/city/currency fields and CRUD routes', () => {
  const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build());
  const props = doc.components.schemas.CreateTransportCostDto.properties;
  assert.equal(props.amount.multipleOf, 0.01); assert.equal(props.amount.minimum, 0);
  assert.ok(doc.paths['/api/itineraries/{id}/transport-costs'].post); assert.ok(doc.paths['/api/itineraries/{id}/transport-costs'].get);
  assert.ok(doc.paths['/api/transport-costs/{id}'].patch); assert.ok(doc.paths['/api/transport-costs/{id}'].delete);
});
