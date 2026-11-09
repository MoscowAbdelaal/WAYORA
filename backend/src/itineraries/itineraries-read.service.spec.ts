import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { Country } from '../common/reference/country.schema';
import { City } from '../common/reference/city.schema';
import { ResourceAccessPolicy } from '../modules/authorization/resource-access.policy';
import { UserRole } from '../modules/auth/schemas/user.schema';
import { ItinerariesService } from './itineraries.service';
import { ItineraryDocument } from './schemas/itinerary.schema';

function query(value: unknown) {
  const chain = { sort: jest.fn(), skip: jest.fn(), limit: jest.fn(), lean: jest.fn(), exec: jest.fn().mockResolvedValue(value) };
  for (const method of ['sort', 'skip', 'limit', 'lean'] as const) chain[method].mockReturnValue(chain);
  return chain;
}

describe('Itinerary reads (ITN-03)', () => {
  const ownerId = new Types.ObjectId();
  const id = new Types.ObjectId();
  const actor = { id: ownerId.toString(), role: UserRole.Administrator, name: 'Owner', email: 'owner@example.com', mustChangePassword: false };
  const record = { _id: id, ownerId, title: 'Trip', countries: ['EG'], startDate: new Date('2026-12-01'), updatedAt: new Date(), cityIds: ['CAI'], numberOfDays: 2 };
  let rows: ReturnType<typeof query>;
  let one: ReturnType<typeof query>;
  let model: { find: jest.Mock; findOne: jest.Mock; countDocuments: jest.Mock };
  let countryModel: { find: jest.Mock };
  let cityModel: { find: jest.Mock };
  let service: ItinerariesService;
  beforeEach(() => {
    rows = query([record]); one = query(record);
    model = { find: jest.fn().mockReturnValue(rows), findOne: jest.fn().mockReturnValue(one), countDocuments: jest.fn().mockReturnValue(query(12)) };
    countryModel = { find: jest.fn().mockReturnValue(query([{ code: 'EG', name: 'Seeded country name' }])) };
    cityModel = { find: jest.fn().mockReturnValue(query([{ city_id: 'CAI', name: 'Seeded city name', country_code: 'EG' }])) };
    service = new ItinerariesService(model as unknown as Model<ItineraryDocument>, new ResourceAccessPolicy(), countryModel as unknown as Model<Country>, cityModel as unknown as Model<City>);
  });

  it('filters both rows and count by owner, sorts newest first with a stable tie-break, and paginates', async () => {
    const result = await service.list(actor, { page: 2, limit: 10 });
    const filter = { ownerId };
    expect(model.find).toHaveBeenCalledWith(filter);
    expect(model.countDocuments).toHaveBeenCalledWith(filter);
    expect(rows.sort).toHaveBeenCalledWith({ updatedAt: -1, _id: -1 });
    expect(rows.skip).toHaveBeenCalledWith(10);
    expect(rows.limit).toHaveBeenCalledWith(10);
    expect(result).toMatchObject({ total: 12, page: 2, limit: 10, totalPages: 2 });
    expect(result.items[0]).toMatchObject({ title: 'Trip', numberOfDays: 2, visibility: 'Private', countries: [{ code: 'EG', name: 'Seeded country name' }], cities: [{ city_id: 'CAI', name: 'Seeded city name', country_code: 'EG' }] });
  });

  it('returns a valid empty list without requiring seeded references', async () => {
    rows.exec.mockResolvedValue([]); model.countDocuments.mockReturnValue(query(0));
    await expect(service.list(actor, { page: 1, limit: 10 })).resolves.toEqual({ items: [], total: 0, page: 1, limit: 10, totalPages: 0 });
    expect(countryModel.find).not.toHaveBeenCalled();
  });

  it('returns full owned details with canonical names', async () => {
    const result = await service.detail(id.toString(), actor);
    expect(model.findOne).toHaveBeenCalledWith({ _id: id, ownerId });
    expect(result).toMatchObject({ _id: id, ownerId, startDate: record.startDate, countries: [{ code: 'EG', name: 'Seeded country name' }] });
  });

  it('uses private/zero-day/empty-city defaults for existing ITN-01 records', async () => {
    one.exec.mockResolvedValue({ ...record, cityIds: undefined, numberOfDays: undefined });
    expect(await service.detail(id.toString(), actor)).toMatchObject({ numberOfDays: 0, visibility: 'Private', cities: [] });
    expect(cityModel.find).not.toHaveBeenCalled();
  });

  it('returns the same 404 for missing and non-owned IDs, including administrators', async () => {
    one.exec.mockResolvedValue(null);
    await expect(service.detail(id.toString(), actor)).rejects.toBeInstanceOf(NotFoundException);
    expect(countryModel.find).not.toHaveBeenCalled();
  });

  it('rejects malformed identifiers before querying persistence', async () => {
    await expect(service.detail('invalid', actor)).rejects.toBeInstanceOf(NotFoundException);
    expect(model.findOne).not.toHaveBeenCalled();
  });

  it('fails explicitly instead of inventing unknown country or city names', async () => {
    countryModel.find.mockReturnValue(query([]));
    await expect(service.detail(id.toString(), actor)).rejects.toBeInstanceOf(ServiceUnavailableException);
    countryModel.find.mockReturnValue(query([{ code: 'EG', name: 'Seeded country name' }]));
    cityModel.find.mockReturnValue(query([]));
    await expect(service.detail(id.toString(), actor)).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
