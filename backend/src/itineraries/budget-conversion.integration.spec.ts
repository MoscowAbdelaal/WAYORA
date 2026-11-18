import { Test } from '@nestjs/testing';
import { INestApplication, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { User, UserRole, UserSchema } from '../modules/auth/schemas/user.schema';
import { Itinerary, ItinerarySchema } from './schemas/itinerary.schema';
import { ExchangeRateSnapshot, ExchangeRateSnapshotSchema } from './schemas/exchange-rate-snapshot.schema';
import { BudgetEntriesService } from './budget-entries.service';
import { BudgetCalculatorService } from './budget-calculator.service';
import { BudgetConversionService } from './budget-conversion.service';
import { BudgetConversionController } from './budget-conversion.controller';
import { ExchangeRatesService, FX_CLOCK, FX_FETCH } from './exchange-rates.service';
import { AuthorizationModule } from '../modules/authorization/authorization.module';
import { AccessTokenGuard } from '../modules/auth/access-token.guard';
import { AuthSessionService } from '../modules/auth/auth-session.service';

describe('ITN-18 budget conversion, daily cache and fallback', () => {
  let mongo: MongoMemoryServer, connection: Connection, countries: Model<Country>, users: Model<User>, itineraries: Model<Itinerary>,
    snapshots: Model<ExchangeRateSnapshot>, app: INestApplication, provider: jest.Mock, rates: ExchangeRatesService;
  let now = new Date('2026-11-18T12:00:00Z');
  const ownerId = new Types.ObjectId(), otherId = new Types.ObjectId();
  const settings: Record<string, string> = { 'fxrates.apiUrl': 'https://api.fxratesapi.com/latest', 'fxrates.apiKey': 'test-key-never-returned', 'fxrates.baseCurrency': 'USD' };
  const payload = (extra = {}) => ({ success: true, base: 'USD', date: '2026-11-18T00:00:00.000Z', rates: { USD: 1, EGP: 50, GBP: 0.8 }, ...extra });
  const ok = (data = payload()) => new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json' } });
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn18-isolated-test' }).asPromise();
    countries = connection.model(Country.name, CountrySchema); users = connection.model(User.name, UserSchema);
    itineraries = connection.model(Itinerary.name, ItinerarySchema); snapshots = connection.model(ExchangeRateSnapshot.name, ExchangeRateSnapshotSchema);
    await countries.create([{ code: 'EG', name: 'Egypt', currency: 'EGP' }, { code: 'GB', name: 'United Kingdom', currency: 'GBP' }, { code: 'US', name: 'United States', currency: 'USD' }]);
    provider = jest.fn();
    const fixture = await Test.createTestingModule({ imports: [AuthorizationModule], controllers: [BudgetConversionController],
      providers: [BudgetEntriesService, BudgetCalculatorService, ExchangeRatesService, BudgetConversionService, AccessTokenGuard,
        { provide: getModelToken(Itinerary.name), useValue: itineraries }, { provide: getModelToken(Country.name), useValue: countries },
        { provide: getModelToken(User.name), useValue: users }, { provide: getModelToken(ExchangeRateSnapshot.name), useValue: snapshots },
        { provide: ConfigService, useValue: { get: (key: string) => settings[key] } }, { provide: FX_FETCH, useValue: provider },
        { provide: FX_CLOCK, useValue: () => now },
        { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token: string) => {
          if (!['owner', 'forced'].includes(token) && !Object.values(UserRole).includes(token as UserRole)) throw new UnauthorizedException();
          return { id: (['owner', 'forced'].includes(token) ? ownerId : otherId).toString(), name: token, email: 'test@example.com',
            role: ['owner', 'forced'].includes(token) ? UserRole.RegisteredUser : token, mustChangePassword: token === 'forced' };
        } } },
      ],
    }).compile();
    app = fixture.createNestApplication(); app.setGlobalPrefix('api'); await app.init(); rates = app.get(ExchangeRatesService);
  }, 60000);
  beforeEach(async () => {
    await itineraries.deleteMany({}); await users.deleteMany({}); await snapshots.deleteMany({});
    await users.create({ _id: ownerId, name: 'Owner', email: 'owner@example.com', passwordHash: 'test-only', termsAndPrivacyConsent: true, preferredCurrency: 'EGP' });
    provider.mockReset(); provider.mockImplementation(async () => ok()); now = new Date('2026-11-18T12:00:00Z');
  });
  afterAll(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });
  function converted(id: string, token = 'owner') {
    const req = request(app.getHttpServer()).get(`/api/itineraries/${id}/budget-summary/converted`);
    return token ? req.set('Cookie', `access_token=${encodeURIComponent(token)}`) : req;
  }
  function trip(currency = 'GBP', amount = '10.00') {
    return itineraries.create({ title: 'Conversion acceptance', ownerId, countries: ['EG'], startDate: '2026-11-18', days: [
      { cityId: 'cairo', budgetEntries: [{ category: 'Food', amount: Types.Decimal128.fromString(amount), currency }] },
    ] });
  }
  async function cached(day = '2026-11-17', ratesValue = { USD: '1', EGP: '40', GBP: '0.8' }) {
    return snapshots.create({ _id: day, status: 'ready', provider: 'FXRatesAPI', baseCurrency: 'USD', attemptedAt: new Date(day),
      fetchedAt: new Date(`${day}T12:00:00Z`), rateDate: day, providerDate: `${day}T00:00:00.000Z`, rates: ratesValue });
  }
  it('converts into the profile currency, preserves original entries and exposes reproducible pair/date metadata', async () => {
    const record = await trip(), before = await itineraries.findById(record._id).lean();
    const response = await converted(record.id).expect(200), result = response.body;
    expect(result.byCurrency[0].total).toBe('10.00'); expect(result.byCurrency[0].currency).toBe('GBP');
    expect(result.conversion).toMatchObject({ targetCurrency: 'EGP', total: '625.00', rateDate: '2026-11-18', snapshotId: '2026-11-18', cached: false, stale: false });
    expect(result.conversion.appliedRates[0]).toMatchObject({ sourceCurrency: 'GBP', targetCurrency: 'EGP', sourceBaseRate: '0.8', targetBaseRate: '50', numerator: '500', denominator: '8' });
    expect(await itineraries.findById(record._id).lean()).toEqual(before);
    expect(JSON.stringify(result)).not.toContain('test-key-never-returned');
    const url = new URL(provider.mock.calls[0][0]); expect(url.searchParams.get('currencies')).toBe('EGP,GBP,USD');
    expect((await snapshots.findById('2026-11-18').lean())!.rates).toEqual({ USD: '1', EGP: '50', GBP: '0.8' });
  });
  it('reuses one daily snapshot across repeated requests, profile changes and new service instances', async () => {
    const record = await trip(); await converted(record.id).expect(200); await converted(record.id).expect(200);
    await users.updateOne({ _id: ownerId }, { $set: { preferredCurrency: 'USD' } });
    expect((await converted(record.id).expect(200)).body.conversion.total).toBe('12.50');
    const second = new ExchangeRatesService({ get: (key: string) => settings[key] } as ConfigService, countries, snapshots, provider, () => now);
    expect((await second.select(['GBP', 'USD'], await second.supported())).snapshot._id).toBe('2026-11-18');
    expect(provider).toHaveBeenCalledTimes(1); expect(await snapshots.countDocuments({})).toBe(1);
  });
  it('uses a unique daily reservation across concurrent independent service instances', async () => {
    provider.mockImplementation(async () => { await new Promise((resolve) => setTimeout(resolve, 40)); return ok(); });
    const other = new ExchangeRatesService({ get: (key: string) => settings[key] } as ConfigService, countries, snapshots, provider, () => now);
    const supported = await rates.supported();
    const selected = await Promise.all([rates.select(['GBP', 'EGP'], supported), other.select(['GBP', 'EGP'], supported), rates.select(['GBP', 'EGP'], supported)]);
    expect(selected.every((item) => item.snapshot.rateDate === '2026-11-18')).toBe(true); expect(provider).toHaveBeenCalledTimes(1);
    expect(selected.filter((item) => !item.cached)).toHaveLength(1);
  });
  it('refreshes once on the next UTC day while preserving prior dated snapshots', async () => {
    const record = await trip(); await converted(record.id).expect(200);
    now = new Date('2026-11-19T00:01:00Z'); provider.mockImplementation(async () => ok(payload({ date: '2026-11-19T00:00:00Z' })));
    expect((await converted(record.id).expect(200)).body.conversion.rateDate).toBe('2026-11-19');
    expect(provider).toHaveBeenCalledTimes(2); expect(await snapshots.countDocuments({})).toBe(2);
  });
  it('falls back to the newest complete cached rates on API failure and does not retry that day', async () => {
    await cached('2026-11-16'); await cached(); const record = await trip();
    provider.mockRejectedValue(new Error('Private upstream URL/key must not leak'));
    const result = (await converted(record.id).expect(200)).body.conversion;
    expect(result).toMatchObject({ total: '500.00', rateDate: '2026-11-17', stale: true, cached: true, fallbackReason: 'daily-refresh-failed' });
    await converted(record.id).expect(200); expect(provider).toHaveBeenCalledTimes(1);
    expect((await snapshots.findById('2026-11-18'))!.status).toBe('failed');
  });
  it('fails safely without cached rates and still limits failed API attempts to once daily', async () => {
    const record = await trip(); provider.mockRejectedValue(new Error('Unavailable'));
    await converted(record.id).expect(503); await converted(record.id).expect(503); expect(provider).toHaveBeenCalledTimes(1);
  });
  it.each([payload({ success: false }), payload({ base: 'EUR' }), payload({ date: 'bad' }), payload({ date: '2026-11-19T00:00:00Z' }),
    payload({ rates: { USD: 1, GBP: -1, EGP: 50 } }), payload({ rates: { USD: 1, GBP: 0, EGP: 50 } }),
    payload({ rates: { USD: 1, GBP: 'NaN', EGP: 50 } }), payload({ rates: { USD: 2, GBP: 1, EGP: 50 } }),
  ])('rejects malformed provider data without inventing replacement rates: %j', async (data) => {
    const record = await trip(); provider.mockImplementation(async () => ok(data));
    await converted(record.id).expect(503); expect((await snapshots.findById('2026-11-18'))!.status).toBe('failed');
  });
  it('handles HTTP errors and missing pairs with a clear unavailable response', async () => {
    const record = await trip(); provider.mockImplementation(async () => new Response('rate limited', { status: 429 }));
    await converted(record.id).expect(503);
    await snapshots.deleteMany({}); provider.mockImplementation(async () => ok(payload({ rates: { USD: 1, EGP: 50 } })));
    await converted(record.id).expect(503);
  });
  it('uses an older complete snapshot when a newer snapshot lacks a required pair', async () => {
    await cached(); const record = await trip(); provider.mockImplementation(async () => ok(payload({ rates: { USD: 1, EGP: 50 } })));
    const result = (await converted(record.id).expect(200)).body.conversion;
    expect(result.total).toBe('500.00'); expect(result.rateDate).toBe('2026-11-17'); expect(result.stale).toBe(true);
  });
  it('exposes the provider rate date rather than substituting the fetch day', async () => {
    const record = await trip(); provider.mockImplementation(async () => ok(payload({ date: '2026-11-17T12:00:00.000Z' })));
    const result = (await converted(record.id).expect(200)).body.conversion;
    expect(result.rateDate).toBe('2026-11-17'); expect(result.snapshotId).toBe('2026-11-18'); expect(result.stale).toBe(true);
  });
  it.each(['XXX', '', null])('rejects unsupported or missing profile preference %s before external requests', async (preferredCurrency) => {
    const record = await trip(); await users.collection.updateOne({ _id: ownerId }, { $set: { preferredCurrency } });
    await converted(record.id).expect(400); expect(provider).not.toHaveBeenCalled();
  });
  it('rejects unsupported source currencies before contacting the provider', async () => {
    const record = await trip('XXX'); await converted(record.id).expect(400); expect(provider).not.toHaveBeenCalled();
  });
  it('uses exact identity conversion without requiring external quotes or a fictional rate date', async () => {
    const record = await trip('EGP'); const result = (await converted(record.id).expect(200)).body.conversion;
    expect(result.total).toBe('10.00'); expect(result.rateDate).toBeNull(); expect(result.appliedRates[0].kind).toBe('identity'); expect(provider).not.toHaveBeenCalled();
  });
  it('returns valid empty conversions and preserves explicit unresolved legacy costs', async () => {
    const record = await itineraries.create({ title: 'Empty', ownerId, countries: ['EG'], startDate: now, days: [] });
    expect((await converted(record.id).expect(200)).body.conversion.total).toBe('0.00');
    await itineraries.updateOne({ _id: record._id }, { $push: { days: { _id: new Types.ObjectId(), cityId: 'cairo', activities: [{ name: 'Legacy', cost: Types.Decimal128.fromString('5') }] } } });
    const result = (await converted(record.id).expect(200)).body;
    expect(result.status).toBe('incomplete'); expect(result.conversion.status).toBe('incomplete'); expect(result.unresolvedCosts).toHaveLength(1); expect(provider).not.toHaveBeenCalled();
  });
  it('rounds half-up consistently at day/source/category buckets and sums rounded days/categories', async () => {
    const record = await trip('GBP', '0.01');
    await itineraries.updateOne({ _id: record._id }, { $push: { days: { cityId: 'cairo', budgetEntries: [{ category: 'Food', amount: Types.Decimal128.fromString('0.01'), currency: 'GBP' }] } } });
    provider.mockImplementation(async () => ok(payload({ rates: { USD: 1, GBP: 2, EGP: 1 } })));
    const result = (await converted(record.id).expect(200)).body.conversion;
    expect(result.total).toBe('0.02'); expect(result.days.map((day: { total: string }) => day.total)).toEqual(['0.01', '0.01']); expect(result.categories.Food).toBe('0.02');
  });
  it.each(Object.values(UserRole))('denies non-owner %s before reading preferences or fetching rates', async (role) => {
    const record = await trip(); await converted(record.id, role).expect(404); expect(provider).not.toHaveBeenCalled();
  });
  it('denies missing/invalid cookies and forced-password sessions', async () => {
    const record = await trip();
    for (const [token, status] of [['', 401], ['invalid', 401], ['forced', 403]] as const) await converted(record.id, token).expect(status);
    expect(provider).not.toHaveBeenCalled();
  });
  it('does not write itinerary originals, user preferences, or unrelated booking price records', async () => {
    const bookings = connection.collection('read_only_booking_fixture'); await bookings.insertOne({ type: 'flight', price: 12345, currency: 'EGP' });
    const record = await trip(); const before = await bookings.findOne({});
    await converted(record.id).expect(200); expect(await bookings.findOne({})).toEqual(before);
    expect((await users.findById(ownerId))!.preferredCurrency).toBe('EGP'); await bookings.deleteMany({});
  });
  it('documents the converted route and rate metadata in Swagger', () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(doc.paths['/api/itineraries/{id}/budget-summary/converted'].get).toBeDefined();
    expect(doc.components!.schemas!.ConvertedBudgetSummaryDto).toBeDefined();
  });
});
