import { INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import type { IncomingMessage } from 'node:http';
import request from 'supertest';
import { App } from 'supertest/types';
import { City, CitySchema } from '../common/reference/city.schema';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { AuthSessionService } from '../modules/auth/auth-session.service';
import { AccountStatus, UserRole } from '../modules/auth/schemas/user.schema';
import { AuthorizationModule } from '../modules/authorization/authorization.module';
import { ItinerariesService } from './itineraries.service';
import { ItineraryBookingsService } from './itinerary-bookings.service';
import { ItineraryPdfController } from './itinerary-pdf.controller';
import { ItineraryPdfRenderer } from './itinerary-pdf.renderer';
import { ItineraryPdfService } from './itinerary-pdf.service';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';

describe('ITN-28 PDF export with real retrieval, authorization and isolated persistence', () => {
  let mongo: MongoMemoryServer, connection: Connection, model: Model<Itinerary>, app: INestApplication<App>;
  const ownerId = new Types.ObjectId(), otherId = new Types.ObjectId();
  // Existing ITN-27 resolves booking eligibility; supply its already-resolved cost at this boundary.
  const bookings = { costs: jest.fn(async (record: Itinerary) => record.days.flatMap((day) => day.bookingLinks.length
    ? [{ dayId: day._id, bookingType: 'flight' as const, amount: '125.50', currency: 'USD' }] : [])) };
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn28-isolated' }).asPromise();
    model = connection.model(Itinerary.name, ItinerarySchema);
    const countries = connection.model(Country.name, CountrySchema), cities = connection.model(City.name, CitySchema);
    await countries.create({ code: 'EG', name: 'Egypt' });
    await cities.create({ city_id: 'cairo', name: 'Cairo', country_code: 'EG' });
    await connection.collection('users').insertOne({ _id: ownerId, name: 'Public author', status: AccountStatus.Active, email: 'not-for-pdf@example.com' });
    const fixture = await Test.createTestingModule({
      imports: [AuthorizationModule], controllers: [ItineraryPdfController],
      providers: [ItinerariesService, ItineraryPdfService, ItineraryPdfRenderer,
        { provide: getModelToken(Itinerary.name), useValue: model },
        { provide: getModelToken(Country.name), useValue: countries },
        { provide: getModelToken(City.name), useValue: cities },
        { provide: ItineraryBookingsService, useValue: bookings },
        { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token: string) => {
          if (!['owner', 'other', 'admin', 'forced'].includes(token)) throw new UnauthorizedException();
          return { id: (token === 'owner' || token === 'forced' ? ownerId : otherId).toString(), name: 'Test', email: 'test@example.com',
            role: token === 'admin' ? UserRole.Administrator : UserRole.RegisteredUser, mustChangePassword: token === 'forced' };
        } } },
      ],
    }).compile();
    app = fixture.createNestApplication(); app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true, transformOptions: { enableImplicitConversion: true } }));
    await app.init();
  }, 60000);
  afterAll(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });
  beforeEach(async () => {
    await model.deleteMany({}); bookings.costs.mockClear();
    await connection.collection('users').updateOne({ _id: ownerId }, { $set: { status: AccountStatus.Active } });
  });
  async function trip(visibility: 'Private' | 'Public' = 'Private') {
    return model.create({ title: 'Saved trip', ownerId, countries: ['EG'], startDate: new Date('2030-12-01'), visibility,
      days: [{ cityId: 'cairo', notes: 'First saved note', activities: [{ name: 'Museum', description: 'Saved description', cost: '5.00', costCurrency: 'USD' }],
        budgetEntries: [{ category: 'Food', amount: '10.00', currency: 'USD' }], bookingLinks: [{ bookingType: 'flight', bookingId: new Types.ObjectId() }] },
      { cityId: 'cairo', notes: 'Second saved note' }] });
  }
  function download(id: string, token = 'owner', query = '') {
    return request(app.getHttpServer()).get(`/api/itineraries/${id}/pdf${query}`).set('Cookie', `access_token=${token}`)
      .buffer(true).parse((res: IncomingMessage, callback: (error: Error | null, body?: Buffer) => void) => {
        const chunks: Buffer[] = []; res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => callback(null, Buffer.concat(chunks))); res.on('error', callback);
      });
  }
  async function text(bytes: Buffer) {
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, useSystemFonts: false });
    try {
      const pdf = await task.promise; const pages: string[] = [];
      for (let i = 1; i <= pdf.numPages; i++) pages.push((await (await pdf.getPage(i)).getTextContent()).items.map((item) => 'str' in item ? item.str : '').join(' '));
      return pages.join(' ');
    } finally { await task.destroy(); }
  }
  it('exports the owner’s current saved days, activities and exact shared budgets without changing stored data', async () => {
    const record = await trip(), before = await model.findById(record._id).lean();
    const result = await download(record.id).expect(200);
    expect(result.headers['content-type']).toMatch(/^application\/pdf/);
    expect(result.headers['content-disposition']).toBe(`attachment; filename="itinerary-${record.id}.pdf"`);
    expect(result.headers['cache-control']).toBe('no-store'); expect(result.headers['x-content-type-options']).toBe('nosniff');
    const content = await text(result.body);
    expect(content).toContain('Saved trip'); expect(content).toContain('Museum'); expect(content).toContain('USD total: 140.50');
    expect(content.indexOf('First saved note')).toBeLessThan(content.indexOf('Second saved note'));
    expect(content).not.toContain(record.days[0].bookingLinks[0].bookingId.toString());
    expect(bookings.costs).toHaveBeenCalledTimes(1);
    expect(await model.findById(record._id).lean()).toEqual(before);
  });
  it('uses newly saved title, notes, start date and day order on the next export', async () => {
    const record = await trip();
    await download(record.id).expect(200);
    await model.updateOne({ _id: record._id }, { $set: { title: 'Updated title', startDate: new Date('2031-01-31'), days: [record.days[1], record.days[0]] } });
    const content = await text((await download(record.id).expect(200)).body);
    expect(content).toContain('Updated title'); expect(content).toContain('2031-02-01');
    expect(content.indexOf('Second saved note')).toBeLessThan(content.indexOf('First saved note'));
  });
  it('supports inline browser printing without changing the PDF media type', async () => {
    const record = await trip(); const result = await download(record.id, 'owner', '?disposition=inline').expect(200);
    expect(result.headers['content-disposition']).toMatch(/^inline;/); expect(result.body.subarray(0, 5).toString()).toBe('%PDF-');
  });
  it.each(['other', 'admin'])('rejects a different authenticated %s from exporting Private content', async (token) => {
    const record = await trip(); await download(record.id, token).expect(404); expect(bookings.costs).not.toHaveBeenCalled();
  });
  it('permits authenticated Public viewing with author and budgets but no private account or booking fields', async () => {
    const record = await trip('Public'); const content = await text((await download(record.id, 'other').expect(200)).body);
    expect(content).toContain('Author: Public author'); expect(content).toContain('USD total: 140.50');
    expect(content).not.toContain('not-for-pdf@example.com'); expect(content).not.toContain(record.days[0].bookingLinks[0].bookingId.toString());
    await model.updateOne({ _id: record._id }, { $set: { visibility: 'Private' } });
    await download(record.id, 'other').expect(404);
  });
  it.each(['hidden', 'deleted', 'deactivated'])('rejects an unavailable %s Public resource using the existing public policy', async (state) => {
    const record = await trip('Public');
    if (state === 'deactivated') await connection.collection('users').updateOne({ _id: ownerId }, { $set: { status: AccountStatus.Deactivated } });
    else await model.collection.updateOne({ _id: record._id }, { $set: state === 'hidden' ? { isHidden: true } : { isDeleted: true } });
    await download(record.id, 'other').expect(404);
  });
  it.each(['', 'invalid'])('rejects missing/invalid authentication (%s)', async (token) => {
    const record = await trip(); await download(record.id, token).expect(401);
  });
  it('keeps forced-password-change restrictions', async () => { const record = await trip(); await download(record.id, 'forced').expect(403); });
  it.each(['bad-id', new Types.ObjectId().toString()])('rejects invalid/missing itinerary %s', async (id) => { await download(id).expect(404); });
  it.each(['?disposition=invalid', '?disposition=inline&ownerId=spoofed'])('validates the export query %s', async (query) => {
    const record = await trip(); await download(record.id, 'owner', query).expect(400); expect(bookings.costs).not.toHaveBeenCalled();
  });
  it('returns a JSON 503 instead of a partial PDF when source references are unavailable', async () => {
    const record = await trip(); await model.updateOne({ _id: record._id }, { $set: { countries: ['MISSING'] } });
    const result = await request(app.getHttpServer()).get(`/api/itineraries/${record.id}/pdf`).set('Cookie', 'access_token=owner').expect(503);
    expect(result.headers['content-type']).toMatch(/application\/json/); expect(result.headers['content-disposition']).toBeUndefined();
  });
  it('documents a binary response and optional inline/attachment query in OpenAPI', () => {
    const document = SwaggerModule.createDocument(app, new DocumentBuilder().addCookieAuth('access_token', { type: 'apiKey', in: 'cookie' }, 'accessCookie').build());
    const operation = document.paths['/api/itineraries/{id}/pdf'].get!;
    expect(operation.responses['200']).toMatchObject({ content: { 'application/pdf': { schema: { type: 'string', format: 'binary' } } } });
    expect(operation.parameters).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'disposition', required: false })]));
  });
});
