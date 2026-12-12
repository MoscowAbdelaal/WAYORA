import { Reflector } from '@nestjs/core';
import { REQUIRED_ROLES_METADATA } from '../authorization/roles.decorator';
import { UserRole } from '../auth/schemas/user.schema';
import { AdminAuditLogController } from './admin-audit-log.controller';

describe('AdminAuditLogController (GEN-07)', () => {
  it('restricts audit-log reads to administrators', () => {
    const roles = new Reflector().get<UserRole[]>(
      REQUIRED_ROLES_METADATA,
      AdminAuditLogController.prototype.list,
    );

    expect(roles).toEqual([UserRole.Administrator]);
  });
});
