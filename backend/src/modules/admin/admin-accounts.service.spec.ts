import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Model } from 'mongoose';
import { AccountStatus, User, UserRole } from '../auth/schemas/user.schema';
import { AuthSession } from '../auth/schemas/auth-session.schema';
import { NotificationService } from '../notifications/notification.service';
import { AdminAuditLogService } from './admin-audit-log.service';
import { ListAccountsQueryDto } from './dto/list-accounts-query.dto';
import { AdminAccountsService } from './admin-accounts.service';

describe('AdminAccountsService', () => {
  let service: AdminAccountsService;
  let users: { find: jest.Mock; countDocuments: jest.Mock; findById: jest.Mock; updateOne: jest.Mock };
  let notificationService: { createNotification: jest.Mock };
  let auditLog: { record: jest.Mock };
  let authSessions: { updateMany: jest.Mock };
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
      findById: jest.fn(),
      updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    };
    notificationService = { createNotification: jest.fn().mockResolvedValue({}) };
    auditLog = { record: jest.fn().mockResolvedValue({}) };
    authSessions = { updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }) };
    service = new AdminAccountsService(
      users as unknown as Model<User>,
      notificationService as unknown as NotificationService,
      auditLog as unknown as AdminAuditLogService,
      authSessions as unknown as Model<AuthSession>,
    );
  });

  it('returns the default page with only the administration fields', async () => {
    const result = await service.listAccounts(new ListAccountsQueryDto());

    expect(users.find).toHaveBeenCalledWith({});
    expect(queryBuilder.select).toHaveBeenCalledWith('name email role status createdAt');
    expect(queryBuilder.sort).toHaveBeenCalledWith({ createdAt: -1, _id: 1 });
    expect(queryBuilder.skip).toHaveBeenCalledWith(0);
    expect(queryBuilder.limit).toHaveBeenCalledWith(10);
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
        limit: 10,
        total: 45,
        totalPages: 5,
        hasNextPage: true,
        hasPreviousPage: false,
      },
    });
    expect(JSON.stringify(result)).not.toMatch(/passwordHash|failedLoginAttempts|token|temporaryPassword/);
  });

  it('returns an empty account collection with zero-page metadata when filters match nothing', async () => {
    queryBuilder.lean.mockResolvedValueOnce([]);
    users.countDocuments.mockResolvedValueOnce(0);

    await expect(service.listAccounts(Object.assign(new ListAccountsQueryDto(), { search: 'missing@example.com' })))
      .resolves.toEqual({
        accounts: [],
        pagination: {
          page: 1,
          limit: 10,
          total: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
  });

  it('reports legacy accounts without a stored status as Active', async () => {
    queryBuilder.lean.mockResolvedValueOnce([{
      name: 'Legacy account',
      email: 'legacy@example.com',
      role: UserRole.RegisteredUser,
      createdAt: new Date('2024-03-11T10:30:00.000Z'),
    }]);

    const result = await service.listAccounts(new ListAccountsQueryDto());

    expect(result.accounts[0]).toMatchObject({
      name: 'Legacy account',
      status: AccountStatus.Active,
      registrationDate: new Date('2024-03-11T10:30:00.000Z'),
    });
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

  describe('account status controls', () => {
    const activeAccount = { _id: '6712f8a64ed426807929a123', role: UserRole.RegisteredUser, status: AccountStatus.Active };
    let accountQuery: { select: jest.Mock };

    beforeEach(() => {
      accountQuery = { select: jest.fn().mockResolvedValue(activeAccount) };
      users.findById.mockReturnValue(accountQuery);
    });

    it.each([UserRole.RegisteredUser, UserRole.AirlineModerator, UserRole.HotelModerator])(
      'suspends %s accounts, notifies the target, and preserves other records',
      async (role) => {
        accountQuery.select.mockResolvedValue({ ...activeAccount, role });

        const result = await service.suspendAccount(activeAccount._id, 'admin-id');

        expect(users.updateOne).toHaveBeenCalledWith(
          { _id: activeAccount._id, role, $or: [{ status: AccountStatus.Active }, { status: { $exists: false } }] },
          { $set: { status: AccountStatus.Suspended } },
        );
        expect(notificationService.createNotification).toHaveBeenCalledWith(activeAccount._id, expect.objectContaining({
          type: 'account_suspension',
          category: 'account',
        }));
        expect(auditLog.record).toHaveBeenCalledWith('admin-id', 'account_suspended', 'account', activeAccount._id);
        expect(authSessions.updateMany).toHaveBeenCalledWith(
          { userId: activeAccount._id, revokedAt: null },
          { $set: { revokedAt: expect.any(Date) } },
        );
        expect(result).toEqual({ id: activeAccount._id, status: AccountStatus.Suspended });
      },
    );

    it('reactivates only a suspended account and does not create a suspension notification', async () => {
      accountQuery.select.mockResolvedValue({ ...activeAccount, status: AccountStatus.Suspended });

      await expect(service.reactivateAccount(activeAccount._id, 'admin-id')).resolves.toEqual({
        id: activeAccount._id,
        status: AccountStatus.Active,
      });
      expect(users.updateOne).toHaveBeenCalledWith(
        { _id: activeAccount._id, role: activeAccount.role, status: AccountStatus.Suspended },
        { $set: { status: AccountStatus.Active } },
      );
      expect(notificationService.createNotification).not.toHaveBeenCalled();
      expect(auditLog.record).toHaveBeenCalledWith('admin-id', 'account_reactivated', 'account', activeAccount._id);
      expect(authSessions.updateMany).not.toHaveBeenCalled();
    });

    it('does not change account state when audit logging is not configured', async () => {
      const serviceWithoutAudit = new AdminAccountsService(
        users as unknown as Model<User>,
        notificationService as unknown as NotificationService,
        undefined,
        authSessions as unknown as Model<AuthSession>,
      );

      await expect(serviceWithoutAudit.suspendAccount(activeAccount._id, 'admin-id'))
        .rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(users.findById).not.toHaveBeenCalled();
      expect(users.updateOne).not.toHaveBeenCalled();
    });

    it('rejects malformed and unknown IDs', async () => {
      await expect(service.suspendAccount('bad-id', 'admin-id')).rejects.toBeInstanceOf(BadRequestException);
      users.findById.mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
      await expect(service.suspendAccount('6712f8a64ed426807929a123', 'admin-id')).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([
      ['administrator', UserRole.Administrator, AccountStatus.Active, 'suspend'],
      ['deactivated', UserRole.RegisteredUser, AccountStatus.Deactivated, 'suspend'],
      ['already active', UserRole.RegisteredUser, AccountStatus.Active, 'reactivate'],
    ])('rejects invalid %s status transitions', async (_label, role, status, action) => {
      accountQuery.select.mockResolvedValue({ ...activeAccount, role, status });
      const operation = action === 'suspend'
        ? service.suspendAccount(activeAccount._id, 'admin-id')
        : service.reactivateAccount(activeAccount._id, 'admin-id');
      await expect(operation).rejects.toBeInstanceOf(action === 'suspend' && role === UserRole.Administrator
        ? BadRequestException
        : ConflictException);
      expect(users.updateOne).not.toHaveBeenCalled();
    });

    it('rejects a concurrent status change without sending a notification', async () => {
      users.updateOne.mockResolvedValue({ matchedCount: 0 });
      await expect(service.suspendAccount(activeAccount._id, 'admin-id')).rejects.toBeInstanceOf(ConflictException);
      expect(notificationService.createNotification).not.toHaveBeenCalled();
    });
  });
});
