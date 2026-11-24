import { ServiceUnavailableException } from '@nestjs/common';
import { Model } from 'mongoose';
import { AdminAuditAction, AdminAuditLog, AdminAuditTargetType } from './schemas/admin-audit-log.schema';
import { AdminAuditLogService } from './admin-audit-log.service';
import { ListAuditLogsQueryDto } from './dto/list-audit-logs-query.dto';

describe('AdminAuditLogService', () => {
  it('appends the administrator action and returns its generated metadata', async () => {
    const createdAt = new Date('2026-11-05T10:00:00.000Z');
    const logs = {
      create: jest.fn().mockResolvedValue({
        _id: { toString: () => 'log-id' },
        get: () => createdAt,
      }),
    };
    const service = new AdminAuditLogService(logs as unknown as Model<AdminAuditLog>);

    await expect(service.record(
      'admin-id',
      AdminAuditAction.AccountSuspended,
      AdminAuditTargetType.Account,
      'account-id',
    )).resolves.toEqual({ id: 'log-id', occurredAt: createdAt });
    expect(logs.create).toHaveBeenCalledWith({
      actorId: 'admin-id',
      action: AdminAuditAction.AccountSuspended,
      targetType: AdminAuditTargetType.Account,
      targetId: 'account-id',
    });
  });

  it('fails closed if audit persistence is unavailable', async () => {
    await expect(new AdminAuditLogService().record(
      'admin-id',
      AdminAuditAction.AccountSuspended,
      AdminAuditTargetType.Account,
      'account-id',
    )).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('lists immutable audit fields with filters and pagination', async () => {
    const occurredAt = new Date('2026-11-05T10:00:00.000Z');
    const chain = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([{ _id: { toString: () => 'log-id' }, actorId: 'admin-id', action: AdminAuditAction.AccountSuspended, targetType: AdminAuditTargetType.Account, targetId: 'account-id', occurredAt }]),
    };
    const logs = {
      find: jest.fn().mockReturnValue(chain),
      countDocuments: jest.fn().mockResolvedValue(3),
    };
    const service = new AdminAuditLogService(logs as unknown as Model<AdminAuditLog>);

    await expect(service.list({ action: AdminAuditAction.AccountSuspended, page: 2, limit: 2 } as ListAuditLogsQueryDto)).resolves.toEqual({
      auditLogs: [{ id: 'log-id', actorId: 'admin-id', action: AdminAuditAction.AccountSuspended, targetType: AdminAuditTargetType.Account, targetId: 'account-id', occurredAt }],
      pagination: { page: 2, limit: 2, total: 3, totalPages: 2, hasNextPage: false, hasPreviousPage: true },
    });
    expect(logs.find).toHaveBeenCalledWith({ action: AdminAuditAction.AccountSuspended });
    expect(chain.select).toHaveBeenCalledWith('actorId action targetType targetId occurredAt');
  });

  it('returns an empty audit-log collection with zero-page metadata', async () => {
    const chain = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn().mockResolvedValue([]),
    };
    const logs = {
      find: jest.fn().mockReturnValue(chain),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    const service = new AdminAuditLogService(logs as unknown as Model<AdminAuditLog>);

    await expect(service.list(new ListAuditLogsQueryDto())).resolves.toEqual({
      auditLogs: [],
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
});
