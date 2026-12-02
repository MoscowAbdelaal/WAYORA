import { Reflector } from '@nestjs/core';
import { UserRole } from '../auth/schemas/user.schema';
import { REQUIRED_ROLES_METADATA } from '../authorization/roles.decorator';
import { AdminSelectionOptionsController } from './admin-selection-options.controller';

describe('AdminSelectionOptionsController authorization', () => {
  it('requires an administrator role for the directory endpoint', () => {
    const reflector = new Reflector();
    expect(reflector.get<UserRole[]>(REQUIRED_ROLES_METADATA, AdminSelectionOptionsController.prototype.list))
      .toEqual([UserRole.Administrator]);
  });
});
