import { Reflector } from '@nestjs/core';
import { UserRole } from '../auth/schemas/user.schema';
import { REQUIRED_ROLES_METADATA } from '../authorization/roles.decorator';
import { AdminContentModerationController } from './admin-content-moderation.controller';

describe('AdminContentModerationController (GEN-10)', () => {
  it('restricts hidden-content reads and moderation actions to administrators', () => {
    const reflector = new Reflector();

    for (const handler of ['getContent', 'hide', 'remove'] as const) {
      expect(reflector.get<UserRole[]>(REQUIRED_ROLES_METADATA, AdminContentModerationController.prototype[handler]))
        .toEqual([UserRole.Administrator]);
    }
  });
});
