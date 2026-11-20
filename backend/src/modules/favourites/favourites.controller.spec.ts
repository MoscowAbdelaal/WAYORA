import { validate } from 'class-validator';
import { UserRole } from '../auth/schemas/user.schema';
import { Authorize } from '../authorization/authorize.decorator';
import { AddFavouriteDto } from './dto/add-favourite.dto';
import { FavouritesController } from './favourites.controller';
import { FavouriteItemType } from './schemas/favourite.schema';

describe('FavouritesController', () => {
  const service = { add: jest.fn(), list: jest.fn(), remove: jest.fn() };
  const controller = new FavouritesController(service as any);
  const request = { authUser: { id: 'user-1', role: UserRole.RegisteredUser } } as any;
  beforeEach(() => jest.clearAllMocks());

  it('is restricted to registered users with the same metadata the Authorize decorator produces', () => {
    @Authorize(UserRole.RegisteredUser)
    class Reference {}
    const keys = Reflect.getMetadataKeys(Reference).filter((key) => !String(key).startsWith('design:'));
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      expect(Reflect.getMetadata(key, FavouritesController)).toEqual(Reflect.getMetadata(key, Reference));
    }
  });

  it('always takes the user id and role from the authenticated request, never from the client', async () => {
    service.add.mockResolvedValue({ id: 'fav-1' });
    service.list.mockResolvedValue({ favourites: [] });
    service.remove.mockResolvedValue({ message: 'Favourite removed successfully' });
    const body = { itemType: FavouriteItemType.Hotel, itemId: '507f1f77bcf86cd799439011', userId: 'attacker' } as AddFavouriteDto;

    await controller.add(body, request);
    await controller.list(request);
    await controller.remove('507f1f77bcf86cd799439012', request);

    expect(service.add).toHaveBeenCalledWith('user-1', UserRole.RegisteredUser, body);
    expect(service.list).toHaveBeenCalledWith('user-1', UserRole.RegisteredUser);
    expect(service.remove).toHaveBeenCalledWith('user-1', UserRole.RegisteredUser, '507f1f77bcf86cd799439012');
  });
});

describe('AddFavouriteDto validation', () => {
  const build = (data: Record<string, unknown>) => Object.assign(new AddFavouriteDto(), data);

  it('accepts a hotel or itinerary with a valid ObjectId', async () => {
    expect(await validate(build({ itemType: 'hotel', itemId: '507f1f77bcf86cd799439011' }))).toHaveLength(0);
    expect(await validate(build({ itemType: 'itinerary', itemId: '507f1f77bcf86cd799439011' }))).toHaveLength(0);
  });

  it.each([
    ['unknown itemType', { itemType: 'flight', itemId: '507f1f77bcf86cd799439011' }],
    ['missing itemType', { itemId: '507f1f77bcf86cd799439011' }],
    ['malformed itemId', { itemType: 'hotel', itemId: '123' }],
    ['missing itemId', { itemType: 'hotel' }],
  ])('rejects %s', async (_label, data) => {
    expect((await validate(build(data))).length).toBeGreaterThan(0);
  });
});
