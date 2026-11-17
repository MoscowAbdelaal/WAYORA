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
import { ItinerariesController } from './itineraries.controller';
import { ItinerariesService } from './itineraries.service';
import { ItineraryCityGroupingService } from './itinerary-city-grouping.service';
import { ItineraryActivitiesController } from './itinerary-activities.controller';
import { ItineraryActivitiesService } from './itinerary-activities.service';
import { TransportCostsController } from './transport-costs.controller';
import { TransportCostsService } from './transport-costs.service';
import { BudgetEntriesController } from './budget-entries.controller';
import { BudgetEntriesService } from './budget-entries.service';
import { BudgetCalculatorService } from './budget-calculator.service';
import { AuthorizationModule } from '../modules/authorization/authorization.module';
import { AccessTokenGuard } from '../modules/auth/access-token.guard';
import { AuthSessionService } from '../modules/auth/auth-session.service';
import { UserRole } from '../modules/auth/schemas/user.schema';

describe('ITN-14 budgets through HTTP and isolated MongoDB', () => {
  let mongo: MongoMemoryServer, connection: Connection, model: Model<Itinerary>, app: INestApplication;
  const ownerId = new Types.ObjectId(), otherId = new Types.ObjectId();
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itn14-isolated-test' }).asPromise();
    model = connection.model(Itinerary.name, ItinerarySchema);
    const countries = connection.model(Country.name, CountrySchema), cities = connection.model(City.name, CitySchema);
    await countries.create([{ code: 'EG', name: 'Egypt', currency: 'EGP' }, { code: 'GB', name: 'United Kingdom', currency: 'GBP' }]);
    await cities.create([{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, { city_id: 'london', name: 'London', country_code: 'GB' }]);
    const fixture = await Test.createTestingModule({ imports: [AuthorizationModule],
      controllers: [ItinerariesController, BudgetEntriesController, ItineraryActivitiesController, TransportCostsController],
      providers: [ItinerariesService, ItineraryCityGroupingService, BudgetEntriesService, BudgetCalculatorService,
        ItineraryActivitiesService, TransportCostsService, AccessTokenGuard,
        { provide: getModelToken(Itinerary.name), useValue: model }, { provide: getModelToken(Country.name), useValue: countries },
        { provide: getModelToken(City.name), useValue: cities },
        { provide: AuthSessionService, useValue: { authenticateAccessToken: async (token: string) => {
          if (!['owner', 'forced'].includes(token) && !Object.values(UserRole).includes(token as UserRole)) throw new UnauthorizedException();
          return { id: (['owner', 'forced'].includes(token) ? ownerId : otherId).toString(), role: ['owner', 'forced'].includes(token) ? UserRole.RegisteredUser : token,
          name: token, email: 'test@example.com', mustChangePassword: token === 'forced' };
        } } },
      ],
    }).compile();
    app = fixture.createNestApplication(); app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true,
      transformOptions: { enableImplicitConversion: true } }));
    await app.init();
  }, 60000);
  beforeEach(async () => { await model.deleteMany({}); }); // Only this new local temporary database.
  afterAll(async () => { await app?.close(); await connection?.close(); await mongo?.stop(); });
  const call = (method: 'get' | 'post' | 'patch' | 'delete', path: string, cookie = 'owner') => {
    const req = request(app.getHttpServer())[method](`/api${path}`);
    return cookie ? req.set('Cookie', `access_token=${encodeURIComponent(cookie)}`) : req;
  };
  const trip = () => model.create({ title: 'Budget acceptance', ownerId, countries: ['EG'], startDate: '2028-02-28',
    days: [{ cityId: 'cairo', notes: '' }, { cityId: 'cairo', notes: '' }, { cityId: 'london', notes: '' }] });
  const budgetPath = (id: string, dayId: string) => `/itineraries/${id}/days/${dayId}/budgets`;
  const summary = async (id: string) => (await call('get', `/itineraries/${id}/budget-summary`).expect(200)).body;

  it('supports CRUD and read/list; exact category/day/itinerary totals change after edits and deletion', async () => {
    const record = await trip(), path = budgetPath(record.id, record.days[0]._id.toString());
    await call('get', path).expect(200, { items: [] });
    const a = (await call('post', path).send({ category: 'Food', amount: 0.10, currency: ' egp ' }).expect(201)).body;
    const b = (await call('post', path).send({ category: 'Food', amount: 0.20, currency: 'EGP' }).expect(201)).body;
    expect((await summary(record.id)).byCurrency[0].total).toBe('0.30');
    expect((await model.findById(record._id).lean())!.days[0].budgetEntries[0].amount._bsontype).toBe('Decimal128');
    const updated = (await call('patch', `/budgets/${a._id}`).send({ category: 'Accommodation', amount: 3 }).expect(200)).body;
    expect(updated._id).toBe(a._id);
    const totals = await summary(record.id);
    expect(totals.byCurrency[0].categories).toMatchObject({ Food: '0.20', Accommodation: '3.00' });
    expect(totals.byCurrency[0].total).toBe('3.20'); expect(totals.days[0].byCurrency).toEqual(totals.byCurrency);
    await call('delete', `/budgets/${b._id}`).expect(200, { deleted: true });
    expect((await summary(record.id)).byCurrency[0].total).toBe('3.00');
    await call('delete', `/budgets/${b._id}`).expect(404);
    const detail = (await call('get', `/itineraries/${record.id}`).expect(200)).body;
    expect(detail.days[0].budgetEntries[0].amount).toBe(3);
  });
  it('includes each category, activity and transport once; separates source currencies from city/platform currencies', async () => {
    const record = await trip(), dayId = record.days[0]._id.toString(), path = budgetPath(record.id, dayId);
    for (const [category, amount] of [['Food', 1], ['Accommodation', 2], ['In-city Transport', 3], ['Activities', 4]] as const) {
      await call('post', path).send({ category, amount, currency: 'EGP' }).expect(201);
    }
    const activity = (await call('post', `/itineraries/${record.id}/days/${dayId}/activities`).send({ name: 'Visit', cost: 5, costCurrency: 'EGP' }).expect(201)).body;
    const transport = (await call('post', `/itineraries/${record.id}/transport-costs`).send({ mode: 'Train', fromCityId: 'cairo', toCityId: 'london', amount: 6, currency: 'EGP', dayId }).expect(201)).body;
    await call('post', path).send({ category: 'Food', amount: 7, currency: 'GBP' }).expect(201);
    const result = await summary(record.id);
    expect(result.byCurrency.map((item: { total: string }) => item.total)).toEqual(['21.00', '7.00']);
    expect(result.byCurrency[0].categories.Activities).toBe('9.00'); expect(result.byCurrency[0].intercityTransport).toBe('6.00');
    expect(await summary(record.id)).toEqual(result);
    await call('patch', `/activities/${activity._id}`).send({ cost: 10 }).expect(200);
    await call('patch', `/transport-costs/${transport._id}`).send({ amount: 8 }).expect(200);
    expect((await summary(record.id)).byCurrency[0].total).toBe('28.00');
    await call('delete', `/activities/${activity._id}`).expect(200); await call('delete', `/transport-costs/${transport._id}`).expect(200);
    expect((await summary(record.id)).byCurrency[0].total).toBe('10.00');
  });
  it.each([{}, { category: 'Other', amount: 1, currency: 'EGP' }, { category: 'food', amount: 1, currency: 'EGP' },
    { category: 'Food', amount: -1, currency: 'EGP' }, { category: 'Food', amount: '1', currency: 'EGP' },
    { category: 'Food', amount: null, currency: 'EGP' }, { category: 'Food', amount: true, currency: 'EGP' },
    { category: 'Food', amount: 0.001, currency: 'EGP' }, { category: 'Food', amount: 1000000000, currency: 'EGP' },
    { category: 'Food', amount: 1, currency: 'XXX' }, { category: 'Food', amount: 1, currency: 'Egyptian pound' },
    { category: 'Food', amount: 1, currency: 'EGP', ownerId: otherId.toString() },
  ])('rejects invalid create payload without writes: %j', async (input) => {
    const record = await trip(), before = await model.findById(record._id).lean();
    await call('post', budgetPath(record.id, record.days[0]._id.toString())).send(input).expect(400);
    expect(await model.findById(record._id).lean()).toEqual(before);
  });
  it('rejects missing/foreign/legacy days and nonexistent budgets without attaching costs to another itinerary', async () => {
    const record = await trip(), other = await trip();
    for (const dayId of [new Types.ObjectId().toString(), other.days[0]._id.toString(), 'bad']) {
      await call('post', budgetPath(record.id, dayId)).send({ category: 'Food', amount: 1, currency: 'EGP' }).expect(404);
    }
    await model.collection.updateOne({ _id: record._id }, { $unset: { days: '' } });
    await call('post', budgetPath(record.id, other.days[0]._id.toString())).send({ category: 'Food', amount: 1, currency: 'EGP' }).expect(404);
    expect((await summary(record.id)).days).toEqual([]);
    for (const id of ['bad', new Types.ObjectId().toString()]) {
      await call('patch', `/budgets/${id}`).send({ amount: 1 }).expect(404); await call('delete', `/budgets/${id}`).expect(404);
    }
  });
  it('rejects invalid edits and ownership/day injection without changing existing entries', async () => {
    const record = await trip();
    const entry = (await call('post', budgetPath(record.id, record.days[0]._id.toString())).send({ category: 'Food', amount: 0, currency: 'EGP' }).expect(201)).body;
    const before = await model.findById(record._id).lean();
    for (const input of [{}, { category: null }, { amount: -1 }, { currency: 'XXX' }, { dayId: record.days[1]._id.toString() }]) {
      await call('patch', `/budgets/${entry._id}`).send(input).expect(400);
    }
    expect(await model.findById(record._id).lean()).toEqual(before);
  });
  it.each(Object.values(UserRole))('rejects all non-owner %s reads/writes, even if itinerary is Public', async (role) => {
    const record = await trip(), path = budgetPath(record.id, record.days[0]._id.toString());
    const entry = (await call('post', path).send({ category: 'Food', amount: 1, currency: 'EGP' }).expect(201)).body;
    for (const visibility of ['Private', 'Public']) {
      await model.updateOne({ _id: record._id }, { $set: { visibility } }); const before = await model.findById(record._id).lean();
      await call('get', `/itineraries/${record.id}/budget-summary`, role).expect(404);
      await call('get', path, role).expect(404); await call('post', path, role).send({ category: 'Food', amount: 1, currency: 'EGP' }).expect(404);
      await call('patch', `/budgets/${entry._id}`, role).send({ amount: 5 }).expect(404); await call('delete', `/budgets/${entry._id}`, role).expect(404);
      expect(await model.findById(record._id).lean()).toEqual(before);
    }
  });
  it('enforces missing/invalid authentication and forced-password restrictions', async () => {
    const record = await trip(), path = budgetPath(record.id, record.days[0]._id.toString());
    const entry = (await call('post', path).send({ category: 'Food', amount: 1, currency: 'EGP' }).expect(201)).body;
    for (const [cookie, status] of [['', 401], ['invalid', 401], ['forced', 403]] as const) {
      await call('post', path, cookie).send({ category: 'Food', amount: 1, currency: 'EGP' }).expect(status);
      await call('get', `/itineraries/${record.id}/budget-summary`, cookie).expect(status);
      await call('patch', `/budgets/${entry._id}`, cookie).send({ amount: 1 }).expect(status); await call('delete', `/budgets/${entry._id}`, cookie).expect(status);
    }
  });
  it('reports legacy unknown-currency activity costs as incomplete and supports explicit repair', async () => {
    const record = await trip(), dayId = record.days[0]._id, activityId = new Types.ObjectId();
    await model.updateOne({ _id: record._id }, { $push: { 'days.0.activities': { _id: activityId, name: 'Legacy', cost: Types.Decimal128.fromString('3.50') } } });
    const result = await summary(record.id); expect(result.status).toBe('incomplete'); expect(result.byCurrency).toEqual([]);
    expect(result.unresolvedCosts[0]).toMatchObject({ id: activityId.toString(), dayId: dayId.toString(), amount: '3.50' });
    const detail = (await call('get', `/itineraries/${record.id}`).expect(200)).body; expect(detail.cityGroups[0].budgetStatus).toBe('incomplete');
    await call('patch', `/activities/${activityId}`).send({ name: 'Edit legacy without currency' }).expect(400);
    await call('patch', `/activities/${activityId}`).send({ costCurrency: 'EGP' }).expect(200);
    expect((await summary(record.id)).byCurrency[0].categories.Activities).toBe('3.50');
    expect((await summary(record.id)).status).toBe('complete');
  });
  it('requires seeded activity costCurrency and clears amount/currency together', async () => {
    const record = await trip(), path = `/itineraries/${record.id}/days/${record.days[0]._id}/activities`;
    for (const input of [{ name: 'Visit', cost: 0 }, { name: 'Visit', cost: 1, costCurrency: 'XXX' }, { name: 'Visit', costCurrency: 'EGP' }]) {
      await call('post', path).send(input).expect(400);
    }
    const activity = (await call('post', path).send({ name: 'Visit', cost: 0, costCurrency: ' egp ' }).expect(201)).body;
    expect(activity.costCurrency).toBe('EGP');
    const cleared = (await call('patch', `/activities/${activity._id}`).send({ cost: null }).expect(200)).body;
    expect(cleared.costCurrency).toBeNull(); expect(cleared.cost).toBeNull();
    expect((await summary(record.id)).byCurrency).toEqual([]);
  });
  it('reconciles groups, day dates and totals through reorder, start-date edit, city change and day deletion', async () => {
    const record = await trip(), firstDay = record.days[0]._id.toString(), lastDay = record.days[2]._id.toString();
    await call('post', budgetPath(record.id, firstDay)).send({ category: 'Food', amount: 1, currency: 'EGP' }).expect(201);
    await call('post', budgetPath(record.id, lastDay)).send({ category: 'Food', amount: 2, currency: 'EGP' }).expect(201);
    await call('post', `/itineraries/${record.id}/days/${firstDay}/activities`).send({ name: 'Visit', cost: 3, costCurrency: 'EGP' }).expect(201);
    await call('post', `/itineraries/${record.id}/transport-costs`).send({ mode: 'Train', fromCityId: 'cairo', toCityId: 'london', amount: 4, currency: 'EGP', dayId: firstDay }).expect(201);
    const before = await summary(record.id); expect(before.byCurrency[0].total).toBe('10.00');
    const reordered = (await call('patch', `/itineraries/${record.id}/days/reorder`).send({ dayId: lastDay, position: 1 }).expect(200)).body;
    expect(reordered.cityGroups.map((group: { budgetSubtotals: { total: string }[] }) => group.budgetSubtotals[0].total)).toEqual(['2.00', '8.00']);
    expect((await summary(record.id)).byCurrency).toEqual(before.byCurrency);
    await call('patch', `/itineraries/${record.id}`).send({ startDate: '2026-12-31' }).expect(200);
    expect((await summary(record.id)).days.map((day: { date: string }) => day.date)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
    await call('patch', `/itineraries/${record.id}/days/${lastDay}`).send({ cityId: 'cairo' }).expect(200);
    const regrouped = (await call('get', `/itineraries/${record.id}`).expect(200)).body; expect(regrouped.cityGroups[0].budgetSubtotals[0].total).toBe('10.00');
    await call('delete', `/itineraries/${record.id}/days/${firstDay}`).send({ confirm: true }).expect(200);
    const after = await summary(record.id); expect(after.byCurrency[0].total).toBe('2.00'); expect(after.days).toHaveLength(2);
  });
  async function inject(action: () => Promise<unknown>, run: () => PromiseLike<unknown>) {
    const original = model.findOneAndUpdate;
    model.findOneAndUpdate = ((...args: unknown[]) => ({ lean: () => ({ exec: async () => {
      await action(); return (original as Function).apply(model, args).lean().exec();
    } }) })) as typeof model.findOneAndUpdate;
    try { await run(); } finally { model.findOneAndUpdate = original; }
  }
  it('rejects concurrent day deletion or stale budget edits, preserving concurrent values', async () => {
    const record = await trip(), dayId = record.days[0]._id;
    await inject(() => model.updateOne({ _id: record._id }, { $pull: { days: { _id: dayId } } }),
      () => call('post', budgetPath(record.id, dayId.toString())).send({ category: 'Food', amount: 1, currency: 'EGP' }).expect(409));
    const target = record.days[1]._id;
    const entry = (await call('post', budgetPath(record.id, target.toString())).send({ category: 'Food', amount: 1, currency: 'EGP' }).expect(201)).body;
    await inject(() => model.updateOne({ _id: record._id }, { $set: { 'days.0.budgetEntries.0.amount': Types.Decimal128.fromString('2') } }),
      () => call('patch', `/budgets/${entry._id}`).send({ amount: 5 }).expect(409));
    expect((await summary(record.id)).byCurrency[0].total).toBe('2.00');
  });
  it('rejects a concurrent activity cost/currency change rather than storing an invalid pair', async () => {
    const record = await trip();
    const activity = (await call('post', `/itineraries/${record.id}/days/${record.days[0]._id}/activities`)
      .send({ name: 'Visit', cost: 1, costCurrency: 'EGP' }).expect(201)).body;
    await inject(() => model.updateOne({ _id: record._id }, { $set: { 'days.0.activities.0.cost': null, 'days.0.activities.0.costCurrency': null } }),
      () => call('patch', `/activities/${activity._id}`).send({ costCurrency: 'GBP' }).expect(409));
    const stored = (await model.findById(record._id).lean())!.days[0].activities[0];
    expect(stored.cost).toBeNull(); expect(stored.costCurrency).toBeNull();
    expect((await summary(record.id)).byCurrency).toEqual([]);
  });
  it('documents the budget routes, category enum and source-currency summary schema', () => {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().build());
    expect(doc.paths['/api/itineraries/{id}/budget-summary'].get).toBeDefined();
    expect(doc.components!.schemas!.CreateBudgetEntryDto).toMatchObject({ properties: { category: { enum: ['Food', 'Accommodation', 'In-city Transport', 'Activities'] } } });
    expect(doc.components!.schemas!.CurrencyBudgetTotalsDto).toBeDefined();
  });
});
