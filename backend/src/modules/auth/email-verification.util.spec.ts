import { ForbiddenException } from '@nestjs/common';
import { UserRole } from './schemas/user.schema';
import { assertEmailVerified } from './email-verification.util';

describe('assertEmailVerified', () => {
  it('rejects an unverified registered user', () => {
    expect(() => assertEmailVerified({ role: UserRole.RegisteredUser, emailVerified: false }))
      .toThrow(ForbiddenException);
  });

  it('allows verified or legacy sessions and non-user roles', () => {
    expect(() => assertEmailVerified({ role: UserRole.RegisteredUser, emailVerified: true })).not.toThrow();
    expect(() => assertEmailVerified({ role: UserRole.RegisteredUser, emailVerified: undefined })).not.toThrow();
    expect(() => assertEmailVerified({ role: UserRole.Administrator, emailVerified: false })).not.toThrow();
  });
});
