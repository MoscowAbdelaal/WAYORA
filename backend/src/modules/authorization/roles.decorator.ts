import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../auth/schemas/user.schema';

export const REQUIRED_ROLES_METADATA = 'authorization:required-roles';

export const Roles = (...roles: UserRole[]) =>
  SetMetadata(REQUIRED_ROLES_METADATA, roles);
