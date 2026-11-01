import { applyDecorators, UseGuards } from '@nestjs/common';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { RoleGuard } from './role.guard';
import { Roles } from './roles.decorator';

/** Authenticate with the access cookie, then optionally restrict the allowed roles. */
export function Authorize(...roles: UserRole[]) {
  return applyDecorators(
    UseGuards(AccessTokenGuard, RoleGuard),
    ...(roles.length > 0 ? [Roles(...roles)] : []),
  );
}
