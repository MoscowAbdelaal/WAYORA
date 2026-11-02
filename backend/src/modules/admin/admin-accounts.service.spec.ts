import { ServiceUnavailableException } from '@nestjs/common';
import { Model } from 'mongoose';
import { AccountStatus, User, UserRole } from '../auth/schemas/user.schema';
import { ListAccountsQueryDto } from './dto/list-accounts-query.dto';
import { AdminAccountsService } from './admin-accounts.service';

describe('AdminAccountsService', () => {
  let service: AdminAccountsService;
  let users: { find: jest.Mock; countDocuments: jest.Mock };
  let queryBuilder: Record<string, jest.Mock>;

  const records = [
    {
      name: 'Amina Hassan',
      email: 'amina@example.com',
      role: UserRole.RegisteredUser,
      status: AccountStatus.Active,
      createdAt: new Date('2026-10-16T10:30:00.000Z'),
      passwordHash: 'sensitive-hash',
      failedLoginAttempts: 4,
    },
  ];

  beforeEach(() => {
    queryBuilder = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue(records),
    };
    users = {
      find: jest.fn().mockReturnValue(queryBuilder),
      countDocuments: jest.fn().mockResolvedValue(45),
    };
    service = new AdminAccountsService(users as unknown as Model<User>);
  });

  it('returns the default page with only the administration fields', async () => {
    const result = await service.listAccounts(new ListAccountsQueryDto());

    expect(users.find).toHaveBeenCalledWith({});
    expect(queryBuilder.select).toHaveBeenCalledWith('name email role status createdAt');
    expect(queryBuilder.sort).toHaveBeenCalledWith({ createdAt: -1, _id: 1 });
    expect(queryBuilder.skip).toHaveBeenCalledWith(0);
    expect(queryBuilder.limit).toHaveBeenCalledWith(20);
    expect(result).toEqual({
      accounts: [{
        name: 'Amina Hassan',
        email: 'amina@example.com',
        role: UserRole.RegisteredUser,
        status: AccountStatus.Active,
        registrationDate: new Date('2026-10-16T10:30:00.000Z'),
      }],
      pagination: {
        page: 1,
        limit: 20,
        total: 45,
        totalPages: 3,
        hasNextPage: true,
        hasPreviousPage: false,
      },
    });
    expect(JSON.stringify(result)).not.toMatch(/passwordHash|failedLoginAttempts|token|temporaryPassword/);
  });

  it('applies a case-insensitive search across name or email and combines filters', async () => {
    const query = Object.assign(new ListAccountsQueryDto(), {
      search: '  AMINA@Example.com  ',
      role: UserRole.AirlineModerator,
      status: AccountStatus.Suspended,
      page: 2,
      limit: 5,
    });

    await service.listAccounts(query);

    const filter = users.find.mock.calls[0][0];
    expect(filter.role).toBe(UserRole.AirlineModerator);
    expect(filter.status).toBe(AccountStatus.Suspended);
    expect(filter.$or).toHaveLength(2);
    expect(filter.$or[0].name).toEqual(/AMINA@Example\.com/i);
    expect(filter.$or[1].email).toEqual(/AMINA@Example\.com/i);
    expect(queryBuilder.skip).toHaveBeenCalledWith(5);
    expect(queryBuilder.limit).toHaveBeenCalledWith(5);
    expect(users.countDocuments).toHaveBeenCalledWith(filter);
  });

  it('includes all managed account roles when no role filter is supplied', async () => {
    const createdAt = new Date('2026-10-16T10:30:00.000Z');
    queryBuilder.lean.mockResolvedValueOnce(Object.values(UserRole).map((role) => ({
      name: 'Account',
      email: 'account@example.com',
      role,
      status: AccountStatus.Active,
      createdAt,
    })));

    const result = await service.listAccounts(new ListAccountsQueryDto());

    expect(users.find).toHaveBeenCalledWith({});
    expect(result.accounts.map(({ role }) => role)).toEqual(Object.values(UserRole));
  });

  it('ignores empty search text and returns previous-page metadata', async () => {
    const query = Object.assign(new ListAccountsQueryDto(), { search: '  ', page: 3, limit: 20 });

    const result = await service.listAccounts(query);

    expect(users.find).toHaveBeenCalledWith({});
    expect(result.pagination).toEqual({
      page: 3,
      limit: 20,
      total: 45,
      totalPages: 3,
      hasNextPage: false,
      hasPreviousPage: true,
    });
  });

  it('escapes search text so it is treated as literal input', async () => {
    await service.listAccounts(Object.assign(new ListAccountsQueryDto(), { search: 'a.*b' }));
    const expression = users.find.mock.calls[0][0].$or[0].name as RegExp;

    expect(expression.test('a.*b')).toBe(true);
    expect(expression.test('axxxb')).toBe(false);
  });

  it('requires a configured user model', async () => {
    await expect(new AdminAccountsService().listAccounts(new ListAccountsQueryDto()))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
