import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { Country } from '../common/reference/country.schema';
import { City } from '../common/reference/city.schema';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { ResourceAccessPolicy } from '../modules/authorization/resource-access.policy';
import { deriveItineraryDays } from './itinerary-days';
import { ItinerariesService } from './itineraries.service';
import { ItineraryDocument } from './schemas/itinerary.schema';

const query = (value: unknown) => ({ lean: () => ({ exec: async () => value }) });

describe('Itinerary day management (ITN-05)', () => {
  const id = new Types.ObjectId();
  const ownerId = new Types.ObjectId();
  const day = { _id: new Types.ObjectId(), cityId: 'cairo', notes: '' };
  const actor = { id: ownerId.toString(), role: UserRole.Administrator, name: 'Owner', email: 'owner@example.com', mustChangePassword: false };
  let model: { findOne: jest.Mock; findOneAndUpdate: jest.Mock };
  let city: { findOne: jest.Mock; find: jest.Mock };
  let country: { findOne: jest.Mock; find: jest.Mock };
  let record: { _id: Types.ObjectId; ownerId: Types.ObjectId; countries: string[]; startDate: Date; days: typeof day[] };
  let service: ItinerariesService;
  beforeEach(() => {
    record = { _id: id, ownerId, countries: ['EG'], startDate: new Date('2028-02-28'), days: [day] };
    model = { findOne: jest.fn(() => query(record)), findOneAndUpdate: jest.fn(() => query(record)) };
    const seededCity = { city_id: 'cairo', name: 'Cairo', country_code: 'EG' };
    city = { findOne: jest.fn(() => query(seededCity)), find: jest.fn(() => query([seededCity])) };
    country = { findOne: jest.fn(() => query({ code: 'EG', name: 'Egypt' })), find: jest.fn(() => query([{ code: 'EG', name: 'Egypt' }])) };
    service = new ItinerariesService(model as unknown as Model<ItineraryDocument>, new ResourceAccessPolicy(), country as unknown as Model<Country>, city as unknown as Model<City>);
  });

  it('appends canonical city identifiers with an owner-scoped atomic 60-day bound', async () => {
    const result = await service.addDay(id.toString(), actor, { cityId: 'cairo', notes: '$literal notes' });
    expect(city.findOne).toHaveBeenCalledWith({ city_id: 'cairo' });
    expect(country.findOne).toHaveBeenCalledWith({ code: 'EG' });
    const [filter, pipeline] = model.findOneAndUpdate.mock.calls[0];
    expect(filter).toMatchObject({ _id: id, ownerId, $expr: { $lt: [{ $size: { $ifNull: ['$days', []] } }, 60] } });
    expect(pipeline[0].$set.days.$concatArrays[1].$literal[0]).toMatchObject({ cityId: 'cairo', notes: '$literal notes' });
    expect(result.days[0]).toMatchObject({ dayNumber: 1, date: '2028-02-28', city: { city_id: 'cairo', name: 'Cairo' } });
  });

  it('allows the 60th day but rejects the 61st without a write', async () => {
    record.days = Array.from({ length: 59 }, () => ({ ...day, _id: new Types.ObjectId() }));
    await service.addDay(id.toString(), actor, { cityId: 'cairo' });
    record.days.push({ ...day });
    model.findOneAndUpdate.mockClear();
    await expect(service.addDay(id.toString(), actor, { cityId: 'cairo' })).rejects.toBeInstanceOf(BadRequestException);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('fails closed if another request takes the final available slot', async () => {
    model.findOneAndUpdate.mockReturnValue(query(null));
    await expect(service.addDay(id.toString(), actor, { cityId: 'cairo' })).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects unknown city identifiers without writing', async () => {
    city.findOne.mockReturnValue(query(null));
    await expect(service.addDay(id.toString(), actor, { cityId: 'Cairo' })).rejects.toBeInstanceOf(BadRequestException);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('rejects a city whose country reference is missing', async () => {
    country.findOne.mockReturnValue(query(null));
    await expect(service.addDay(id.toString(), actor, { cityId: 'cairo' })).rejects.toBeInstanceOf(BadRequestException);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('edits notes without replacing the day identity or order', async () => {
    await service.updateDay(id.toString(), day._id.toString(), actor, { notes: '' });
    const [filter, pipeline] = model.findOneAndUpdate.mock.calls[0];
    expect(filter).toMatchObject({ ownerId, 'days._id': day._id });
    expect(pipeline[0].$set.days.$map.in.$cond[1].$mergeObjects[1]).toEqual({ $literal: { notes: '' } });
    expect(city.findOne).not.toHaveBeenCalled();
  });

  it('validates city changes against the canonical city/country collections', async () => {
    await service.updateDay(id.toString(), day._id.toString(), actor, { cityId: 'cairo' });
    expect(city.findOne).toHaveBeenCalledWith({ city_id: 'cairo' });
    expect(country.findOne).toHaveBeenCalledWith({ code: 'EG' });
  });

  it('rejects empty day updates', async () => {
    await expect(service.updateDay(id.toString(), day._id.toString(), actor, {})).rejects.toBeInstanceOf(BadRequestException);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it.each(['bad', new Types.ObjectId().toString()])('rejects missing or malformed day identifiers: %s', async (dayId) => {
    await expect(service.updateDay(id.toString(), dayId, actor, { notes: 'no' })).rejects.toBeInstanceOf(NotFoundException);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it.each(Object.values(UserRole))('prevents non-owner %s modifications before reference resolution', async (role) => {
    model.findOne.mockReturnValue(query(null));
    const other = { ...actor, id: new Types.ObjectId().toString(), role };
    await expect(service.addDay(id.toString(), other, { cityId: 'cairo' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.updateDay(id.toString(), day._id.toString(), other, { notes: 'no' })).rejects.toBeInstanceOf(NotFoundException);
    expect(model.findOne).toHaveBeenCalledWith({ _id: id, ownerId: new Types.ObjectId(other.id) });
    expect(city.findOne).not.toHaveBeenCalled();
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('derives sequential leap-year and year-boundary dates and reconciles changed start dates', () => {
    const days = [day, day, day];
    expect(deriveItineraryDays(new Date('2028-02-28'), days).map((entry) => [entry.dayNumber, entry.date])).toEqual([[1, '2028-02-28'], [2, '2028-02-29'], [3, '2028-03-01']]);
    expect(deriveItineraryDays(new Date('2026-12-31'), days).map((entry) => entry.date)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
  });
});
