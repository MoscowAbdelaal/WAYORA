import { BadRequestException, NotFoundException } from '@nestjs/common';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose, { Connection, Model, Types } from 'mongoose';
import { City, CitySchema } from '../common/reference/city.schema';
import { Country, CountrySchema } from '../common/reference/country.schema';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../modules/authorization/resource-access.policy';
import { ItinerariesService } from './itineraries.service';
import { Itinerary, ItineraryDocument, ItinerarySchema } from './schemas/itinerary.schema';

describe('Itinerary days against isolated MongoDB', () => {
  let mongo: MongoMemoryServer;
  let connection: Connection;
  let model: Model<Itinerary>;
  let service: ItinerariesService;
  const ownerId = new Types.ObjectId();
  const actor = { id: ownerId.toString(), role: UserRole.Administrator, name: 'Owner', email: 'owner@example.com', mustChangePassword: false };

  beforeAll(async () => {
    mongo = await MongoMemoryServer.create();
    connection = await mongoose.createConnection(mongo.getUri(), { dbName: 'wayora-itinerary-days-test' }).asPromise();
    model = connection.model(Itinerary.name, ItinerarySchema);
    const countries = connection.model(Country.name, CountrySchema);
    const cities = connection.model(City.name, CitySchema);
    await countries.create([{ code: 'EG', name: 'Egypt' }, { code: 'AE', name: 'United Arab Emirates' }]);
    await cities.create([{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, { city_id: 'dubai', name: 'Dubai', country_code: 'AE' }, { city_id: 'orphan', name: 'Orphan', country_code: 'MISSING' }]);
    service = new ItinerariesService(model as unknown as Model<ItineraryDocument>, new ResourceAccessPolicy(), countries, cities);
  }, 60000);

  afterAll(async () => { await connection?.close(); await mongo?.stop(); });
  beforeEach(async () => { await model.deleteMany({}); });

  async function itinerary(days = 0) {
    return model.create({ title: 'Trip', countries: ['EG'], startDate: new Date('2028-02-28'), ownerId,
      days: Array.from({ length: days }, () => ({ cityId: 'cairo', notes: '' })),
    });
  }

  it('persists canonical identifiers and notes, derives dates, and reconciles start-date edits', async () => {
    const trip = await itinerary();
    await service.addDay(trip.id, actor, { cityId: 'cairo', notes: '$special notes' });
    let result = await service.addDay(trip.id, actor, { cityId: 'cairo' });
    expect(result.days.map((day) => day.date)).toEqual(['2028-02-28', '2028-02-29']);
    const dayId = result.days[0]._id.toString();
    result = await service.updateDay(trip.id, dayId, actor, { notes: 'Museum' });
    expect(result.days[0]).toMatchObject({ notes: 'Museum', dayNumber: 1, cityId: 'cairo', city: { name: 'Cairo' } });
    expect(result.cityIds).toEqual(['cairo']);
    expect(result.numberOfDays).toBe(2);
    result = await service.updateDay(trip.id, result.days[1]._id.toString(), actor, { cityId: 'dubai' });
    expect(result.cityIds.sort()).toEqual(['cairo', 'dubai']);
    expect(result.days[1]).toMatchObject({ cityId: 'dubai', dayNumber: 2, date: '2028-02-29', city: { name: 'Dubai', country_code: 'AE' } });
    await service.update(trip.id, actor, { startDate: '2026-12-31' });
    const details = await service.detail(trip.id, actor);
    expect(details.days.map((day) => day.date)).toEqual(['2026-12-31', '2027-01-01']);
    const stored = await model.findById(trip._id).lean();
    expect(stored!.days[0]).toMatchObject({ cityId: 'cairo', notes: 'Museum' });
    expect(stored!.days[0]).not.toHaveProperty('date');
    expect(stored!.days[0]).not.toHaveProperty('city');
  });

  it('allows only one concurrent append when 59 days exist', async () => {
    const trip = await itinerary(59);
    const attempts = await Promise.allSettled([
      service.addDay(trip.id, actor, { cityId: 'cairo' }),
      service.addDay(trip.id, actor, { cityId: 'cairo' }),
    ]);
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1);
    const stored = await model.findById(trip._id).lean();
    expect(stored!.days).toHaveLength(60);
    expect(new Set(stored!.days.map((day) => day._id.toString())).size).toBe(60);
    expect(stored!.numberOfDays).toBe(60);
    await expect(service.addDay(trip.id, actor, { cityId: 'cairo' })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects invalid references and unauthorized actors without writes', async () => {
    const trip = await itinerary();
    await expect(service.addDay(trip.id, actor, { cityId: 'Cairo' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.addDay(trip.id, actor, { cityId: 'orphan' })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.addDay(trip.id, { ...actor, id: new Types.ObjectId().toString() }, { cityId: 'cairo' })).rejects.toBeInstanceOf(NotFoundException);
    expect((await model.findById(trip._id))!.days).toHaveLength(0);
  });

  it('adds every day from 1 through 60, rejects day 61 unchanged, and permits editing at capacity', async () => {
    const trip = await itinerary();
    for (let index = 0; index < 60; index++) {
      const result = await service.addDay(trip.id, actor, { cityId: 'cairo', notes: `Plan ${index + 1}` });
      expect(result.numberOfDays).toBe(index + 1);
      expect(result.days).toHaveLength(index + 1);
      expect(result.days[index]).toMatchObject({
        dayNumber: index + 1,
        date: new Date(Date.UTC(2028, 1, 28 + index)).toISOString().slice(0, 10),
        cityId: 'cairo', notes: `Plan ${index + 1}`,
      });
    }
    const before = await model.findById(trip._id).lean();
    await expect(service.addDay(trip.id, actor, { cityId: 'dubai', notes: 'Must not persist' }))
      .rejects.toMatchObject({ status: 400 });
    expect(await model.findById(trip._id).lean()).toEqual(before);
    expect(new Set(before!.days.map((day) => day._id.toString())).size).toBe(60);

    const edited = await service.updateDay(trip.id, before!.days[59]._id.toString(), actor, { cityId: 'dubai', notes: 'Final day updated' });
    expect(edited.days).toHaveLength(60);
    expect(edited.days[59]).toMatchObject({ dayNumber: 60, cityId: 'dubai', notes: 'Final day updated' });
    expect((await model.findById(trip._id))!.numberOfDays).toBe(60);
  }, 20000);

  it.each(Object.values(UserRole))('rejects non-owner %s additions and edits without changing the stored itinerary', async (role) => {
    const trip = await itinerary(1);
    const before = await model.findById(trip._id).lean();
    const other = { ...actor, id: new Types.ObjectId().toString(), role };
    await expect(service.addDay(trip.id, other, { cityId: 'dubai' })).rejects.toMatchObject({ status: 404 });
    await expect(service.updateDay(trip.id, before!.days[0]._id.toString(), other, { cityId: 'dubai', notes: 'Denied' }))
      .rejects.toMatchObject({ status: 404 });
    expect(await model.findById(trip._id).lean()).toEqual(before);
  });

  it.each(['unknown-city', 'Cairo', 'orphan'])('rejects invalid city %s on both add and edit with no partial write', async (cityId) => {
    const trip = await itinerary(1);
    const before = await model.findById(trip._id).lean();
    await expect(service.addDay(trip.id, actor, { cityId })).rejects.toMatchObject({ status: 400 });
    await expect(service.updateDay(trip.id, before!.days[0]._id.toString(), actor, { cityId, notes: 'Must not persist' }))
      .rejects.toMatchObject({ status: 400 });
    expect(await model.findById(trip._id).lean()).toEqual(before);
  });

  it('reconciles all 60 dates after a start-date edit while preserving day identities, cities and notes', async () => {
    const trip = await itinerary(60);
    await service.updateDay(trip.id, trip.days[0]._id.toString(), actor, { notes: 'Keep my notes' });
    const before = await service.detail(trip.id, actor);
    await service.update(trip.id, actor, { startDate: '2026-12-31' });
    const after = await service.detail(trip.id, actor);
    expect(after.days.map((day) => ({ id: day._id.toString(), cityId: day.cityId, notes: day.notes })))
      .toEqual(before.days.map((day) => ({ id: day._id.toString(), cityId: day.cityId, notes: day.notes })));
    for (let index = 0; index < 60; index++) {
      expect(after.days[index].dayNumber).toBe(index + 1);
      expect(after.days[index].date).toBe(new Date(Date.UTC(2026, 11, 31 + index)).toISOString().slice(0, 10));
    }
    const list = await service.list(actor, { page: 1, limit: 10 });
    expect(list.items[0].days).toEqual(after.days);
    expect(list.items[0].numberOfDays).toBe(60);
  });
});
