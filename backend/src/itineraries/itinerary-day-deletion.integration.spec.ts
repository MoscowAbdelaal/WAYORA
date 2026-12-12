import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { City, CitySchema } from '../common/reference/city.schema';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../modules/authorization/resource-access.policy';
import { ItinerariesService } from './itineraries.service';
import { Itinerary, ItineraryDocument, ItinerarySchema } from './schemas/itinerary.schema';
import { DeleteItineraryDayDto } from './dto/delete-itinerary-day.dto';

describe('ITN-07 day deletion (isolated MongoDB)', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let model: Model<Itinerary>;
  let service: ItinerariesService;
  const ownerId = new Types.ObjectId();
  const actor = { id: ownerId.toString(), role: UserRole.RegisteredUser, name: 'Owner', email: 'owner@example.com', mustChangePassword: false };
  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-day-deletion-test' }).asPromise();
    model = connection.model(Itinerary.name, ItinerarySchema);
    const countries = connection.model(Country.name, CountrySchema);
    const cities = connection.model(City.name, CitySchema);
    await countries.create([{ code: 'EG', name: 'Egypt' }, { code: 'AE', name: 'United Arab Emirates' }]);
    await cities.create([{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, { city_id: 'dubai', name: 'Dubai', country_code: 'AE' }]);
    service = new ItinerariesService(model as unknown as Model<ItineraryDocument>, new ResourceAccessPolicy(), countries, cities);
  }, 60000);
  afterAll(async () => { await connection?.close(); await mongo?.stop(); });

  async function trip(count = 3) {
    return model.create({ title: 'Deletion test', ownerId, countries: ['EG', 'AE'], startDate: '2028-02-28',
      days: Array.from({ length: count }, (_, index) => ({ cityId: index === 1 ? 'dubai' : 'cairo', notes: `Plan ${index + 1}` })),
    });
  }

  it.each([0, 1, 2])('deletes day at index %i and preserves survivor identities, notes, order and dates', async (index) => {
    const record = await trip();
    const survivorIds = record.days.filter((_day, position) => position !== index).map((day) => day._id.toString());
    const survivorNotes = record.days.filter((_day, position) => position !== index).map((day) => day.notes);
    const result = await service.deleteDay(record.id, record.days[index]._id.toString(), actor, { confirm: true });
    expect(result.days.map((day) => day._id.toString())).toEqual(survivorIds);
    expect(result.days.map((day) => day.notes)).toEqual(survivorNotes);
    expect(result.days.map((day) => day.dayNumber)).toEqual([1, 2]);
    expect(result.days.map((day) => day.date)).toEqual(['2028-02-28', '2028-02-29']);
    expect(result.numberOfDays).toBe(2);
    const stored = await model.findById(record._id).lean();
    expect(stored!.days).toHaveLength(2);
    expect(stored!.days.some((day) => day._id.equals(record.days[index]._id))).toBe(false);
    expect(stored!.cityIds.sort()).toEqual(index === 1 ? ['cairo'] : ['cairo', 'dubai']);
    expect(stored!.numberOfDays).toBe(2);
    expect(stored!.title).toBe(record.title);
    expect(stored!.visibility).toBe(record.visibility);
    expect(stored!.countries).toEqual(record.countries);
  });

  it('deletes the only day and allows a new day to start at number 1', async () => {
    const record = await trip(1);
    const result = await service.deleteDay(record.id, record.days[0]._id.toString(), actor, { confirm: true });
    expect(result).toMatchObject({ days: [], cityIds: [], cities: [], numberOfDays: 0 });
    const next = await service.addDay(record.id, actor, { cityId: 'cairo' });
    expect(next.days[0]).toMatchObject({ dayNumber: 1, date: '2028-02-28' });
  });

  it('recalculates itinerary and per-day budget totals after deleting a day', async () => {
    const record = await trip();
    record.days[0].budgetEntries.push({ category: 'Food', amount: Types.Decimal128.fromString('5.00'), currency: 'EGP' } as never);
    record.days[1].budgetEntries.push({ category: 'Food', amount: Types.Decimal128.fromString('10.00'), currency: 'EGP' } as never);
    record.days[2].budgetEntries.push({ category: 'Food', amount: Types.Decimal128.fromString('20.00'), currency: 'EGP' } as never);
    await record.save();

    expect((await service.detail(record.id, actor, true)).budget.byCurrency[0].total).toBe('35.00');
    await service.deleteDay(record.id, record.days[1]._id.toString(), actor, { confirm: true });

    const updated = await service.detail(record.id, actor, true);
    expect(updated.budget.byCurrency[0].total).toBe('25.00');
    expect(updated.budget.days.map((day) => day.dayNumber)).toEqual([1, 2]);
    expect(updated.budget.days.map((day) => day.byCurrency[0].total)).toEqual(['5.00', '20.00']);
  });

  it('rejects missing confirmation at the service boundary without altering data', async () => {
    const record = await trip();
    const before = await model.findById(record._id).lean();
    await expect(service.deleteDay(record.id, record.days[0]._id.toString(), actor, { confirm: false })).rejects.toMatchObject({ status: 400 });
    expect(await model.findById(record._id).lean()).toEqual(before);
  });

  it.each(Object.values(UserRole))('rejects non-owner %s without modifying the itinerary', async (role) => {
    const record = await trip();
    const before = await model.findById(record._id).lean();
    await expect(service.deleteDay(record.id, record.days[0]._id.toString(), { ...actor, role, id: new Types.ObjectId().toString() }, { confirm: true }))
      .rejects.toMatchObject({ status: 404 });
    expect(await model.findById(record._id).lean()).toEqual(before);
  });

  it('rejects repeated, malformed and wrong-itinerary day IDs without removing another day', async () => {
    const first = await trip(); const second = await trip();
    await expect(service.deleteDay(first.id, second.days[0]._id.toString(), actor, { confirm: true })).rejects.toMatchObject({ status: 404 });
    await expect(service.deleteDay(first.id, 'invalid', actor, { confirm: true })).rejects.toMatchObject({ status: 404 });
    await expect(service.deleteDay('invalid', first.days[0]._id.toString(), actor, { confirm: true })).rejects.toMatchObject({ status: 404 });
    await service.deleteDay(first.id, first.days[0]._id.toString(), actor, { confirm: true });
    await expect(service.deleteDay(first.id, first.days[0]._id.toString(), actor, { confirm: true })).rejects.toMatchObject({ status: 404 });
    expect((await model.findById(first._id))!.days).toHaveLength(2);
    expect((await model.findById(second._id))!.days).toHaveLength(3);
  });

  it('handles concurrent deletion of the same day with one successful removal', async () => {
    const record = await trip();
    const results = await Promise.allSettled([1, 2].map(() => service.deleteDay(record.id, record.days[1]._id.toString(), actor, { confirm: true })));
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const failed = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    expect([404, 409]).toContain(failed.reason.getStatus());
    const persisted = await service.detail(record.id, actor);
    expect(persisted.days.map((day) => day.dayNumber)).toEqual([1, 2]);
    expect(persisted.days.map((day) => day.date)).toEqual(['2028-02-28', '2028-02-29']);
    expect(persisted.cityIds).toEqual(['cairo']);
  });

  it('renumbers dates across a year boundary and respects later start-date changes', async () => {
    const record = await trip();
    await service.update(record.id, actor, { startDate: '2026-12-31' });
    await service.deleteDay(record.id, record.days[0]._id.toString(), actor, { confirm: true });
    expect((await service.detail(record.id, actor)).days.map((day) => day.date)).toEqual(['2026-12-31', '2027-01-01']);
    await service.update(record.id, actor, { startDate: '2027-03-01' });
    const result = await service.list(actor, { page: 1, limit: 50 });
    const item = result.items.find((item) => item.days[0]?._id.equals(record.days[1]._id))!;
    expect(item.days.map((day) => day.date)).toEqual(['2027-03-01', '2027-03-02']);
  });
});

describe('ITN-07 explicit confirmation validation', () => {
  it.each([{}, { confirm: false }, { confirm: 'true' }, { confirm: 1 }, { confirm: null }])('rejects %j even with implicit conversion enabled', async (input) => {
    expect((await validate(plainToInstance(DeleteItineraryDayDto, input, { enableImplicitConversion: true }))).length).toBeGreaterThan(0);
  });
  it('accepts only explicit boolean true', async () => {
    expect(await validate(plainToInstance(DeleteItineraryDayDto, { confirm: true }, { enableImplicitConversion: true }))).toHaveLength(0);
  });
});
