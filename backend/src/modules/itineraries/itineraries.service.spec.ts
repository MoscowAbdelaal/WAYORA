import { NotFoundException } from '@nestjs/common';
import { ItinerariesService } from './itineraries.service';
import { ItineraryVisibility } from './schemas/itinerary.schema';
import { UserRole } from '../auth/schemas/user.schema';

describe('ItinerariesService', () => {
  const create = jest.fn();
  const findOne = jest.fn();
  const findById = jest.fn();
  const distinct = jest.fn();
  const find = jest.fn();
  const countDocuments = jest.fn();
  const usersFindById = jest.fn();
  const usersDistinct = jest.fn();
  const service = new ItinerariesService({ assertPrivateItineraryAccess: jest.fn((actor, owner) => { if (actor.id !== owner) throw new NotFoundException(); }) } as any,
    { create, findOne, findById, distinct, find, countDocuments } as any,
    { findById: usersFindById, distinct: usersDistinct } as any);

  beforeEach(() => {
    jest.clearAllMocks();
    distinct.mockResolvedValue([]);
    usersDistinct.mockResolvedValue([]);
    find.mockReturnValue({ sort: () => ({ skip: () => ({ limit: () => ({ lean: () => ({ exec: async () => [] }) }) }) }) });
    countDocuments.mockReturnValue({ exec: async () => 0 });
  });

  it('creates a private itinerary by default and derives its owner from the session', async () => {
    const record = { _id: { toString: () => 'it-1' }, ownerId: { toString: () => 'user-1' }, title: 'Cairo Trip', description: 'A long enough description', destinationCity: 'Cairo', destinationCountry: 'Egypt', startDate: new Date('2027-01-01'), endDate: new Date('2027-01-02'), visibility: ItineraryVisibility.Private, activities: [], clonedFromId: null, createdAt: new Date(), updatedAt: new Date() };
    create.mockResolvedValue(record);
    await service.create({ id: 'user-1', role: UserRole.RegisteredUser } as any, { title: 'Cairo Trip', description: 'A long enough description', destinationCity: 'Cairo', destinationCountry: 'Egypt', startDate: '2027-01-01', endDate: '2027-01-02' });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ ownerId: expect.anything(), visibility: ItineraryVisibility.Private }));
  });

  it('returns a paginated empty result when public search has no matches', async () => {
    await expect(service.searchPublic({ page: 1, limit: 20 } as any)).resolves.toEqual({
      itineraries: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
    });
  });

  it('does not return private itineraries to anonymous viewers', async () => {
    findById.mockResolvedValue({ _id: 'it-1', ownerId: 'owner-1', visibility: ItineraryVisibility.Private });
    await expect(service.findById('507f1f77bcf86cd799439011')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('only clones public itineraries', async () => {
    findOne.mockResolvedValue(null);
    await expect(service.clonePublic({ id: 'user-1', role: UserRole.RegisteredUser } as any, '507f1f77bcf86cd799439011')).rejects.toBeInstanceOf(NotFoundException);
    expect(findOne).toHaveBeenCalledWith({ _id: '507f1f77bcf86cd799439011', visibility: ItineraryVisibility.Public });
  });
});
