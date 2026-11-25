import { ForbiddenException } from '@nestjs/common';
import type { AuthenticatedUser } from './auth-session.service';
import { UserRole } from './schemas/user.schema';

export function assertEmailVerified(actor: Pick<AuthenticatedUser, 'role' | 'emailVerified'>): void {
  if (actor.role === UserRole.RegisteredUser && actor.emailVerified === false) {
    throw new ForbiddenException('Verify your email address before booking');
  }
}
