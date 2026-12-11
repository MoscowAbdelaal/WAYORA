// Compile first; node --test test/itinerary-activity-images.node-test.cjs
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, readdir, readFile, writeFile, unlink, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve, dirname, basename } = require('node:path');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { Test } = require('@nestjs/testing');
const { UnauthorizedException } = require('@nestjs/common');
const { ConfigService } = require('@nestjs/config');
const { getModelToken } = require('@nestjs/mongoose');
const { SwaggerModule, DocumentBuilder } = require('@nestjs/swagger');
const request = require('supertest');
const { Itinerary, ItinerarySchema } = require('../dist/itineraries/schemas/itinerary.schema');
const { MediaAsset, MediaAssetSchema } = require('../dist/modules/media/schemas/media-asset.schema');
const { MediaUploadService } = require('../dist/modules/media/media-upload.service');
const { MediaUploadController } = require('../dist/modules/media/media-upload.controller');
const { MediaEntityType, MAX_IMAGE_SIZE_BYTES } = require('../dist/modules/media/media.constants');
const { ItineraryActivityImagesController } = require('../dist/itineraries/itinerary-activity-images.controller');
const { AuthorizationModule } = require('../dist/modules/authorization/authorization.module');
const { AccessTokenGuard } = require('../dist/modules/auth/access-token.guard');
const { AuthSessionService } = require('../dist/modules/auth/auth-session.service');
const { UserRole } = require('../dist/modules/auth/schemas/user.schema');

const ownerId = new mongoose.Types.ObjectId(), otherId = new mongoose.Types.ObjectId();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6/1sAAAAASUVORK5CYII=', 'base64');
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 2, 0xff, 0xd9]);
let mongo, connection, itineraries, assets, app, storageDir, activeStorageDir;
before(async () => {
  storageDir = await mkdtemp(join(tmpdir(), 'wayora-itn12-')); activeStorageDir = storageDir;
  mongo = await MongoMemoryServer.create();
  connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn12-isolated-test' }).asPromise();
  itineraries = connection.model(Itinerary.name, ItinerarySchema); assets = connection.model(MediaAsset.name, MediaAssetSchema);
  await assets.init(); // The real unique slot index enforces the cap under concurrent uploads.
  const fixture = await Test.createTestingModule({
    imports: [AuthorizationModule], controllers: [ItineraryActivityImagesController, MediaUploadController],
    providers: [MediaUploadService, AccessTokenGuard,
      { provide: getModelToken(Itinerary.name), useValue: itineraries },
      { provide: getModelToken(MediaAsset.name), useValue: assets },
      { provide: ConfigService, useValue: { get: (key) => key === 'media.storageDir' ? activeStorageDir : 'http://localhost:4000' } },
      { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token) => {
        if (!['owner', 'forced'].includes(token) && !Object.values(UserRole).includes(token)) throw new UnauthorizedException();
        return { id: (['owner', 'forced'].includes(token) ? ownerId : otherId).toString(), name: token, email: 'test@example.com',
          role: ['owner', 'forced'].includes(token) ? UserRole.RegisteredUser : token, mustChangePassword: token === 'forced' };
      } } },
    ],
  }).compile();
  app = fixture.createNestApplication(); app.setGlobalPrefix('api'); await app.init();
});
beforeEach(async () => {
  await itineraries.deleteMany({}); await assets.deleteMany({});
  for (const name of await readdir(storageDir)) await unlink(join(storageDir, name));
});
after(async () => {
  await app?.close(); await connection?.close(); await mongo?.stop();
  if (storageDir) {
    assert.equal(dirname(resolve(storageDir)), resolve(tmpdir())); assert.ok(basename(storageDir).startsWith('wayora-itn12-'));
    await rm(storageDir, { recursive: true, force: true }); // Only this verified generated test directory.
  }
});
async function trip() {
  const record = await itineraries.create({ title: 'Image acceptance', ownerId, countries: ['EG'], startDate: '2026-11-14',
    days: [{ cityId: 'cairo', activities: [{ name: 'Visit' }, { name: 'Other visit' }] }] });
  return { record, id: record.days[0].activities[0]._id.toString(), other: record.days[0].activities[1]._id.toString() };
}
function call(method, path, cookie = 'owner') {
  const req = request(app.getHttpServer())[method](`/api${path}`);
  return cookie ? req.set('Cookie', `access_token=${encodeURIComponent(cookie)}`) : req;
}
function upload(id, cookie = 'owner', generic = false) {
  return call('post', generic ? `/media/itinerary-activity/${id}` : `/activities/${id}/images`, cookie);
}
function attach(req, buffer = png, mime = 'image/png', field = 'files') {
  return req.attach(field, buffer, { filename: 'user-controlled.png', contentType: mime });
}
function filePath(image) { return new URL(image.url).pathname; }

test('unit: ownership checks fail closed without persistence and do not reserve files', async () => {
  const service = new MediaUploadService({ get: () => storageDir }, assets);
  await assert.rejects(() => service.upload(MediaEntityType.ItineraryActivity, new mongoose.Types.ObjectId().toString(), ownerId.toString(),
    [{ buffer: png, mimetype: 'image/png', size: png.length }]), /ownership persistence is unavailable/);
  assert.equal(await assets.countDocuments({}), 0);
});
test('owner upload/list/URL retrieval/removal persist through the shared service and filesystem', async () => {
  const { id } = await trip(); const result = await attach(upload(id)).expect(201);
  const image = result.body.images[0]; assert.equal(image.entityId, id); assert.equal(image.entityType, 'itinerary-activity');
  const stored = await assets.findById(image.id).lean(); assert.equal(stored.ownerId, ownerId.toString()); assert.equal(stored.status, 'ready');
  assert.deepEqual(await readFile(join(storageDir, stored.storageName)), png);
  const list = await call('get', `/activities/${id}/images`).expect(200); assert.deepEqual(list.body, result.body);
  const bytes = await call('get', filePath(image).replace('/api', ''), '').expect(200);
  assert.equal(bytes.headers['content-type'], 'image/png'); assert.deepEqual(bytes.body, png);
  const restartedService = new MediaUploadService({ get: (key) => key === 'media.storageDir' ? storageDir : 'http://localhost:4000' }, assets, itineraries);
  assert.deepEqual(await restartedService.listForEntity(MediaEntityType.ItineraryActivity, id, ownerId.toString()), result.body);
  await call('delete', `/activities/${id}/images/${image.id}`).expect(200, { message: 'Image removed successfully' });
  assert.equal(await assets.findById(image.id), null);
  await assert.rejects(readFile(join(storageDir, stored.storageName)), { code: 'ENOENT' });
  await call('get', filePath(image).replace('/api', ''), '').expect(404);
  await call('get', `/activities/${id}/images`).expect(200, { images: [] });
});
test('JPG and PNG uploads use server-generated filenames and permit safe original filename changes', async () => {
  const { id } = await trip();
  const result = await upload(id).attach('files', png, { filename: '../../unsafe.exe', contentType: 'image/png' })
    .attach('files', jpeg, { filename: 'picture.jpg', contentType: 'image/jpeg' }).expect(201);
  assert.match(result.body.images[0].url, /\/[0-9a-f-]{36}\.png$/); assert.match(result.body.images[1].url, /\/[0-9a-f-]{36}\.jpg$/);
});
for (const [label, buffer, mime] of [['GIF', Buffer.from('GIF89a'), 'image/gif'], ['text', Buffer.from('not an image'), 'image/png'],
  ['spoofed MIME', png, 'image/jpeg']]) {
  test(`rejects ${label} without metadata/files`, async () => {
    const { id } = await trip(); await attach(upload(id), buffer, mime).expect(400);
    assert.equal(await assets.countDocuments({}), 0); assert.deepEqual(await readdir(storageDir), []);
  });
}
test('oversized multipart file returns 413 and wrong/missing file fields return 400', async () => {
  const { id } = await trip(); const large = Buffer.alloc(MAX_IMAGE_SIZE_BYTES + 1); png.copy(large);
  await attach(upload(id), large).expect(413); await upload(id).expect(400);
  await attach(upload(id), png, 'image/png', 'image').expect(400);
  assert.equal(await assets.countDocuments({}), 0); assert.deepEqual(await readdir(storageDir), []);
});
test('more than five request files returns 400', async () => {
  const { id } = await trip(); let req = upload(id); for (let i = 0; i < 6; i++) req = attach(req);
  await req.expect(400); assert.equal(await assets.countDocuments({}), 0);
});
test('the maximum permitted file size of exactly 5 MiB is accepted', async () => {
  const { id } = await trip(); const boundary = Buffer.alloc(MAX_IMAGE_SIZE_BYTES); png.copy(boundary);
  const result = await attach(upload(id), boundary).expect(201);
  assert.equal(result.body.images[0].size, MAX_IMAGE_SIZE_BYTES);
});
test('five persisted images reject a sixth; removing one frees its slot', async () => {
  const { id } = await trip(); let req = upload(id); for (let i = 0; i < 5; i++) req = attach(req);
  const result = await req.expect(201); assert.equal(result.body.images.length, 5);
  await attach(upload(id)).expect(400); assert.equal(await assets.countDocuments({}), 5);
  await attach(upload(id.toUpperCase(), 'owner', true)).expect(400);
  await call('get', `/activities/${id.toUpperCase()}/images`).expect(200, result.body);
  await call('delete', `/activities/${id}/images/${result.body.images[0].id}`).expect(200);
  await attach(upload(id)).expect(201); assert.equal(await assets.countDocuments({}), 5);
});
test('concurrent requests cannot exceed five images through feature/generic routes', async () => {
  const { id } = await trip();
  const results = await Promise.all(Array.from({ length: 6 }, (_, i) => attach(upload(id, 'owner', i % 2 === 0))));
  assert.equal(results.filter((result) => result.status === 201).length, 5);
  assert.equal(results.filter((result) => result.status === 400).length, 1);
  assert.equal(await assets.countDocuments({ entityId: id }), 5); assert.equal((await readdir(storageDir)).length, 5);
});
test('a batch exceeding remaining capacity rolls back only its own reservations', async () => {
  const { id } = await trip(); let req = upload(id); for (let i = 0; i < 4; i++) req = attach(req);
  await req.expect(201); const before = await assets.find({}).sort({ slot: 1 }).lean();
  await attach(attach(upload(id))).expect(400);
  assert.deepEqual(await assets.find({}).sort({ slot: 1 }).lean(), before); assert.equal((await readdir(storageDir)).length, 4);
});
test('wrong activity/image/entity IDs cannot remove another image', async () => {
  const { id, other } = await trip(); const result = await attach(upload(id)).expect(201); const image = result.body.images[0];
  await call('delete', `/activities/${other}/images/${image.id}`).expect(404);
  await call('delete', `/activities/${id}/images/${new mongoose.Types.ObjectId()}`).expect(404);
  await call('delete', `/activities/${id}/images/bad`).expect(400);
  await call('delete', `/activities/bad/images/${image.id}`).expect(404);
  await attach(upload(new mongoose.Types.ObjectId().toString())).expect(404);
  assert.equal(await assets.countDocuments({}), 1);
});
for (const role of Object.values(UserRole)) {
  test(`non-owner ${role} cannot upload/list/remove via feature or generic endpoints`, async () => {
    const { id } = await trip(); const result = await attach(upload(id)).expect(201); const image = result.body.images[0];
    const before = await assets.find({}).lean();
    for (const visibility of ['Private', 'Public']) {
      await itineraries.updateMany({}, { $set: { visibility } });
      await attach(upload(id, role)).expect(404); await attach(upload(id, role, true)).expect(404);
      await call('get', `/activities/${id}/images`, role).expect(404);
      await call('delete', `/activities/${id}/images/${image.id}`, role).expect(404);
      await call('delete', `/media/${image.id}`, role).expect(404);
    }
    assert.deepEqual(await assets.find({}).lean(), before); assert.equal((await readdir(storageDir)).length, 1);
  });
}
test('absent/invalid cookies and forced-password sessions cannot upload/remove', async () => {
  const { id } = await trip(); const result = await attach(upload(id)).expect(201); const image = result.body.images[0];
  for (const [cookie, status] of [['', 401], ['invalid', 401], ['forced', 403]]) {
    await attach(upload(id, cookie)).expect(status); await attach(upload(id, cookie, true)).expect(status);
    await call('delete', `/activities/${id}/images/${image.id}`, cookie).expect(status);
    await call('delete', `/media/${image.id}`, cookie).expect(status);
  }
  assert.equal(await assets.countDocuments({}), 1);
});
test('generic owner upload/removal is visible through activity image listing', async () => {
  const { id } = await trip(); const result = await attach(upload(id, 'owner', true)).expect(201);
  await call('get', `/activities/${id}/images`).expect(200, result.body);
  await call('delete', `/media/${result.body.images[0].id}`).expect(200);
  await call('get', `/activities/${id}/images`).expect(200, { images: [] });
});
test('shared hotel upload/removal enforces provider-role and uploader authorization', async () => {
  const administrator = UserRole.Administrator;
  const result = await attach(call('post', '/media/hotel/hotel-test', administrator)).expect(201);
  const image = result.body.images[0];
  await call('delete', `/media/${image.id}`, 'owner').expect(403);
  await call('delete', `/media/${image.id}`, administrator).expect(200);
  assert.equal(await assets.countDocuments({}), 0); assert.deepEqual(await readdir(storageDir), []);
});
test('shared airline-logo limit/replacement validation and byte cleanup still work', async () => {
  const service = app.get(MediaUploadService), owner = ownerId.toString();
  const file = { buffer: png, mimetype: 'image/png', size: png.length };
  const original = await service.upload(MediaEntityType.AirlineLogo, 'airline-test', owner, [file]);
  await assert.rejects(() => service.upload(MediaEntityType.AirlineLogo, 'airline-test', owner, [file]));
  await assert.rejects(() => service.replaceEntityImages(MediaEntityType.AirlineLogo, 'airline-test', owner,
    [{ buffer: Buffer.from('bad'), mimetype: 'image/png', size: 3 }]));
  assert.ok(await assets.findById(original.images[0].id));
  const replacement = await service.replaceEntityImages(MediaEntityType.AirlineLogo, 'airline-test', owner, [file]);
  assert.notEqual(original.images[0].id, replacement.images[0].id);
  assert.equal(await assets.countDocuments({}), 1); assert.equal((await readdir(storageDir)).length, 1);
});
test('storage failure returns 503 without leaving associations', async () => {
  const { id } = await trip(); activeStorageDir = join(storageDir, 'not-a-directory'); await writeFile(activeStorageDir, 'file');
  try { await attach(upload(id)).expect(503); } finally { activeStorageDir = storageDir; }
  assert.equal(await assets.countDocuments({}), 0);
});
test('finalization failure rolls back files and metadata for the entire batch', async () => {
  const { id } = await trip(); const original = assets.updateOne;
  assets.updateOne = async () => { throw new Error('Simulated persistence failure'); };
  try { await attach(attach(upload(id))).expect(503); } finally { assets.updateOne = original; }
  assert.equal(await assets.countDocuments({}), 0); assert.deepEqual(await readdir(storageDir), []);
});
test('activity deletion during upload triggers post-write ownership recheck and cleanup', async () => {
  const { id } = await trip(); const original = itineraries.exists; let calls = 0;
  itineraries.exists = async function (...args) {
    if (++calls === 2) await itineraries.deleteMany({});
    return original.apply(this, args);
  };
  try { await attach(upload(id)).expect(404); } finally { itineraries.exists = original; }
  assert.equal(await assets.countDocuments({}), 0); assert.deepEqual(await readdir(storageDir), []);
});
test('removing an image retains bytes still referenced by another media record', async () => {
  const { id, other } = await trip(); const result = await attach(upload(id)).expect(201); const image = result.body.images[0];
  const asset = await assets.findById(image.id).lean();
  // Simulate legacy shared metadata in this isolated database; normal uploads enforce unique filenames.
  await assets.collection.dropIndex('storageName_1');
  try {
    const shared = await assets.create({ ...asset, _id: new mongoose.Types.ObjectId(), entityId: other });
    await call('delete', `/activities/${id}/images/${image.id}`).expect(200);
    assert.deepEqual(await readFile(join(storageDir, asset.storageName)), png);
    assert.ok(await assets.findById(shared._id));
    await call('delete', `/activities/${other}/images/${shared.id}`).expect(200);
    await assert.rejects(readFile(join(storageDir, asset.storageName)), { code: 'ENOENT' });
  } finally { await assets.deleteMany({}); await assets.collection.createIndex({ storageName: 1 }, { unique: true }); }
});
test('OpenAPI exposes owner-only multipart image routes and shared file serving remains unchanged', () => {
  const doc = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth('access_token', {}, 'accessCookie').build());
  const route = doc.paths['/api/activities/{id}/images'];
  assert.ok(route.get); assert.ok(route.post.requestBody.content['multipart/form-data']);
  assert.equal(route.post.requestBody.content['multipart/form-data'].schema.properties.files.maxItems, 5);
  assert.ok(doc.paths['/api/activities/{id}/images/{imageId}'].delete);
  assert.ok(doc.paths['/api/media/files/{storageName}'].get);
});
