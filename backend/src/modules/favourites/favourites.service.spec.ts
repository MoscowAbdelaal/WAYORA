import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { UserRole } from '../auth/schemas/user.schema';
import { FavouriteItemType } from './schemas/favourite.schema';
import { FavouritesService } from './favourites.service';

describe('FavouritesService', () => {
  const create = jest.fn();
  const find = jest.fn();
  const findOneAndDelete = jest.fn();
  const hotelFindById = jest.fn();
  const itineraryFindById = jest.fn();
  const service = new FavouritesService(
    { create, find, findOneAndDelete } as any,
    { findById: hotelFindById } as any,
    { findById: itineraryFindById } as any,
  );
  beforeEach(() => jest.clearAllMocks());

  it('saves an existing active hotel for the authenticated user', async () => {
    hotelFindById.mockResolvedValue({ id: 'hotel-1', name: 'Hotel' });
    create.mockResolvedValue({ _id: { toString: () => 'fav-1' }, itemType: FavouriteItemType.Hotel, itemId: { toString: () => '507f1f77bcf86cd799439011' }, createdAt: new Date() });
    await expect(service.add('507f1f77bcf86cd799439012', UserRole.RegisteredUser, { itemType: FavouriteItemType.Hotel, itemId: '507f1f77bcf86cd799439011' })).resolves.toMatchObject({ itemType: FavouriteItemType.Hotel, item: { name: 'Hotel' } });
  });

  it('does not allow private itineraries to be saved', async () => {
    itineraryFindById.mockRejectedValue(new NotFoundException());
    await expect(service.add('507f1f77bcf86cd799439012', UserRole.RegisteredUser, { itemType: FavouriteItemType.Itinerary, itemId: '507f1f77bcf86cd799439011' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects duplicate favourites', async () => {
    hotelFindById.mockResolvedValue({ id: 'hotel-1', name: 'Hotel' });
    create.mockRejectedValue({ code: 11000 });
    await expect(service.add('507f1f77bcf86cd799439012', UserRole.RegisteredUser, { itemType: FavouriteItemType.Hotel, itemId: '507f1f77bcf86cd799439011' })).rejects.toBeInstanceOf(ConflictException);
  });


  it('lists only the authenticated user records and safely represents deleted references', async () => {
    find.mockReturnValue({
      sort: () => ({ lean: () => ({ exec: async () => [
        { _id: { toString: () => 'fav-1' }, userId: '507f1f77bcf86cd799439012', itemType: FavouriteItemType.Hotel, itemId: { toString: () => '507f1f77bcf86cd799439011' }, createdAt: new Date() },
        { _id: { toString: () => 'fav-2' }, userId: '507f1f77bcf86cd799439012', itemType: FavouriteItemType.Itinerary, itemId: { toString: () => '507f1f77bcf86cd799439013' }, createdAt: new Date() },
      ] }) }),
    });
    hotelFindById.mockResolvedValue({ id: 'hotel-1', name: 'Hotel' });
    itineraryFindById.mockRejectedValue(new NotFoundException('Itinerary not found'));
    const result = await service.list('507f1f77bcf86cd799439012', UserRole.RegisteredUser);
    expect(find).toHaveBeenCalledWith({ userId: '507f1f77bcf86cd799439012' });
    expect(result.favourites).toHaveLength(2);
    expect(result.favourites[0].item).toMatchObject({ name: 'Hotel' });
    expect(result.favourites[1].item).toBeNull();
  });

  it('removes a favourite owned by the authenticated user', async () => {
    findOneAndDelete.mockResolvedValue({ _id: '507f1f77bcf86cd799439011' });
    await expect(service.remove('507f1f77bcf86cd799439012', UserRole.RegisteredUser, '507f1f77bcf86cd799439011')).resolves.toEqual({ message: 'Favourite removed successfully' });
  });

  it('rejects non-registered roles', async () => {
    await expect(service.list('507f1f77bcf86cd799439012', UserRole.Administrator)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('scopes removal to the authenticated user', async () => {
    findOneAndDelete.mockResolvedValue(null);
    await expect(service.remove('507f1f77bcf86cd799439012', UserRole.RegisteredUser, '507f1f77bcf86cd799439011')).rejects.toBeInstanceOf(NotFoundException);
    expect(findOneAndDelete).toHaveBeenCalledWith({ _id: '507f1f77bcf86cd799439011', userId: '507f1f77bcf86cd799439012' });
  });

  // ---- BON-02 additional coverage (paste just above the final `});`) ----
  describe('additional coverage', () => {
    const USER_ID = '507f1f77bcf86cd799439012';
    const OTHER_USER_ID = '507f1f77bcf86cd799439099';
    const ITEM_ID = '507f1f77bcf86cd799439011';
    const listChain = (rows: unknown[]) => ({ sort: () => ({ lean: () => ({ exec: async () => rows }) }) });
    const record = (type: FavouriteItemType) => ({ _id: { toString: () => 'fav-1' }, itemType: type, itemId: { toString: () => ITEM_ID }, createdAt: new Date('2026-01-01T00:00:00Z') });

    it('saves a public itinerary and resolves it without passing an actor, so private itineraries are never accepted', async () => {
      itineraryFindById.mockResolvedValue({ id: ITEM_ID, title: 'Cairo weekend' });
      create.mockResolvedValue(record(FavouriteItemType.Itinerary));
      await expect(service.add(USER_ID, UserRole.RegisteredUser, { itemType: FavouriteItemType.Itinerary, itemId: ITEM_ID }))
        .resolves.toMatchObject({ itemType: FavouriteItemType.Itinerary, item: { title: 'Cairo weekend' } });
      expect(itineraryFindById).toHaveBeenCalledWith(ITEM_ID);
      expect(create).toHaveBeenCalledWith(expect.objectContaining({ itemType: FavouriteItemType.Itinerary }));
    });

    it('does not create a favourite when the hotel is missing or deactivated', async () => {
      hotelFindById.mockRejectedValue(new NotFoundException('Hotel not found'));
      await expect(service.add(USER_ID, UserRole.RegisteredUser, { itemType: FavouriteItemType.Hotel, itemId: ITEM_ID })).rejects.toBeInstanceOf(NotFoundException);
      expect(create).not.toHaveBeenCalled();
    });

    it('rejects a malformed itemId before touching the hotel, itinerary or favourites stores', async () => {
      await expect(service.add(USER_ID, UserRole.RegisteredUser, { itemType: FavouriteItemType.Hotel, itemId: 'not-an-id' })).rejects.toBeInstanceOf(BadRequestException);
      expect(hotelFindById).not.toHaveBeenCalled();
      expect(itineraryFindById).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    });

    it('rejects duplicate itinerary favourites', async () => {
      itineraryFindById.mockResolvedValue({ id: ITEM_ID });
      create.mockRejectedValue({ code: 11000 });
      await expect(service.add(USER_ID, UserRole.RegisteredUser, { itemType: FavouriteItemType.Itinerary, itemId: ITEM_ID })).rejects.toBeInstanceOf(ConflictException);
    });

    it('does not leak unexpected storage errors as duplicates', async () => {
      hotelFindById.mockResolvedValue({ id: ITEM_ID });
      create.mockRejectedValue(new Error('db down'));
      await expect(service.add(USER_ID, UserRole.RegisteredUser, { itemType: FavouriteItemType.Hotel, itemId: ITEM_ID })).rejects.toThrow('db down');
    });

    it.each([UserRole.Administrator, UserRole.HotelModerator, UserRole.AirlineModerator])('blocks %s from saving or removing favourites', async (role) => {
      await expect(service.add(USER_ID, role, { itemType: FavouriteItemType.Hotel, itemId: ITEM_ID })).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.remove(USER_ID, role, ITEM_ID)).rejects.toBeInstanceOf(NotFoundException);
      expect(create).not.toHaveBeenCalled();
      expect(findOneAndDelete).not.toHaveBeenCalled();
    });

    it('returns an empty list when the user has no favourites', async () => {
      find.mockReturnValue(listChain([]));
      await expect(service.list(USER_ID, UserRole.RegisteredUser)).resolves.toEqual({ favourites: [] });
    });

    it('queries each caller\'s own favourites only', async () => {
      find.mockReturnValue(listChain([]));
      await service.list(USER_ID, UserRole.RegisteredUser);
      await service.list(OTHER_USER_ID, UserRole.RegisteredUser);
      expect(find).toHaveBeenNthCalledWith(1, { userId: USER_ID });
      expect(find).toHaveBeenNthCalledWith(2, { userId: OTHER_USER_ID });
    });

    it('represents a deactivated hotel as item: null instead of failing the whole list', async () => {
      find.mockReturnValue(listChain([record(FavouriteItemType.Hotel)]));
      hotelFindById.mockRejectedValue(new NotFoundException('Hotel not found'));
      const result = await service.list(USER_ID, UserRole.RegisteredUser);
      expect(result.favourites[0]).toMatchObject({ itemType: FavouriteItemType.Hotel, itemId: ITEM_ID, item: null });
    });

    it('does not swallow unexpected lookup errors while listing', async () => {
      find.mockReturnValue(listChain([record(FavouriteItemType.Hotel)]));
      hotelFindById.mockRejectedValue(new Error('boom'));
      await expect(service.list(USER_ID, UserRole.RegisteredUser)).rejects.toThrow('boom');
    });

    it('uses one response shape and never exposes the owner userId', async () => {
      find.mockReturnValue(listChain([record(FavouriteItemType.Hotel)]));
      hotelFindById.mockResolvedValue({ id: ITEM_ID, name: 'Hotel' });
      const { favourites } = await service.list(USER_ID, UserRole.RegisteredUser);
      expect(Object.keys(favourites[0]).sort()).toEqual(['createdAt', 'id', 'item', 'itemId', 'itemType']);
      expect(favourites[0].createdAt).toBe('2026-01-01T00:00:00.000Z');
    });

    it('treats a malformed favourite id as not found without querying the database', async () => {
      await expect(service.remove(USER_ID, UserRole.RegisteredUser, 'nope')).rejects.toBeInstanceOf(NotFoundException);
      expect(findOneAndDelete).not.toHaveBeenCalled();
    });
  });
});
