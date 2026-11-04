import { ServiceUnavailableException } from '@nestjs/common';
import { Model } from 'mongoose';
import { AdminAuditAction, AdminAuditLog, AdminAuditTargetType } from './schemas/admin-audit-log.schema';
import { AdminAuditLogService } from './admin-audit-log.service';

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
});
