import { Model } from 'mongoose';
import { City } from '../../common/reference/city.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { AccountStatus, User, UserRole } from '../auth/schemas/user.schema';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { AdminSelectionOptionsService } from './admin-selection-options.service';

function query<T>(value: T) {
  const chain: { select: jest.Mock; sort: jest.Mock; lean: jest.Mock; exec: jest.Mock } = {
    select: jest.fn(),
    sort: jest.fn(),
    lean: jest.fn(),
    exec: jest.fn().mockResolvedValue(value),
  };
  chain.select.mockReturnValue(chain);
  chain.sort.mockReturnValue(chain);
  chain.lean.mockReturnValue(chain);
  return chain;
}

describe('AdminSelectionOptionsService', () => {
  it('returns labeled account and provider options without secrets', async () => {
    const usersQuery = query([{ _id: { toString: () => 'user-id' }, name: 'Amina Hassan', email: 'amina@example.com', role: UserRole.RegisteredUser }]);
    const airlinesQuery = query([{ _id: { toString: () => 'airline-id' }, name: 'Wayora Air', code: 'WA' }]);
    const hotelsQuery = query([{ _id: { toString: () => 'hotel-id' }, name: 'Cairo House', cityId: 'cairo', countryCode: 'EG' }]);
    const citiesQuery = query([{ city_id: 'cairo', name: 'Cairo' }]);
    const service = new AdminSelectionOptionsService(
      { find: jest.fn(() => usersQuery) } as unknown as Model<User>,
      { find: jest.fn(() => airlinesQuery) } as unknown as Model<Airline>,
      { find: jest.fn(() => hotelsQuery) } as unknown as Model<Hotel>,
      { find: jest.fn(() => citiesQuery) } as unknown as Model<City>,
    );

    await expect(service.list()).resolves.toEqual({
      accounts: [{ id: 'user-id', name: 'Amina Hassan', email: 'amina@example.com', role: UserRole.RegisteredUser, status: AccountStatus.Active }],
      airlines: [{ id: 'airline-id', name: 'Wayora Air', code: 'WA', status: 'Active' }],
      hotels: [{ id: 'hotel-id', name: 'Cairo House', cityId: 'cairo', cityName: 'Cairo', countryCode: 'EG', status: 'Active' }],
    });
    expect(usersQuery.select).toHaveBeenCalledWith('_id name email role status');
    expect(usersQuery.select.mock.calls.join(' ')).not.toContain('password');
  });

  it('fails safely when a required model is unavailable', async () => {
    await expect(new AdminSelectionOptionsService().list()).rejects.toMatchObject({ status: 503 });
  });
});
