import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AccountStatus, UserRole } from '../../auth/schemas/user.schema';
import { ListAccountsQueryDto } from './list-accounts-query.dto';

describe('ListAccountsQueryDto', () => {
  it('accepts valid pagination and account filters', async () => {
    const query = plainToInstance(ListAccountsQueryDto, {
      search: 'amina',
      role: UserRole.HotelModerator,
      status: AccountStatus.Deactivated,
      page: '2',
      limit: '50',
    });

    expect(await validate(query)).toHaveLength(0);
    expect(query.page).toBe(2);
    expect(query.limit).toBe(50);
  });

  it('rejects unsupported roles, statuses, and pagination values', async () => {
    const query = plainToInstance(ListAccountsQueryDto, {
      role: 'Guest',
      status: 'Deleted',
      page: '0',
      limit: '101',
    });

    const errors = await validate(query);
    expect(errors.map(({ property }) => property)).toEqual(expect.arrayContaining([
      'role',
      'status',
      'page',
      'limit',
    ]));
  });

  it('rejects search text longer than 100 characters', async () => {
    const query = plainToInstance(ListAccountsQueryDto, { search: 'a'.repeat(101) });
    const errors = await validate(query);

    expect(errors.map(({ property }) => property)).toContain('search');
  });
});
