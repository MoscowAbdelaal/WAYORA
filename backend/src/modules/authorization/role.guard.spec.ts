import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../auth/schemas/user.schema';
import { REQUIRED_ROLES_METADATA } from './roles.decorator';
import { RoleGuard } from './role.guard';

describe('RoleGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let guard: RoleGuard;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn().mockReturnValue([UserRole.Administrator]) };
    guard = new RoleGuard(reflector as unknown as Reflector);
  });

  it('allows an authenticated user with an explicitly required role', () => {
    expect(guard.canActivate(context({ id: 'admin-1', role: UserRole.Administrator }))).toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
      REQUIRED_ROLES_METADATA,
      [expect.any(Function), expect.any(Function)],
    );
  });

  it('rejects an authenticated user with the wrong role', () => {
    expect(() => guard.canActivate(context({ id: 'user-1', role: UserRole.RegisteredUser })))
      .toThrow(ForbiddenException);
  });

  it('rejects requests without an authenticated identity', () => {
    expect(() => guard.canActivate(context(undefined))).toThrow(UnauthorizedException);
  });

  it('allows any authenticated role when no role metadata is present', () => {
    reflector.getAllAndOverride.mockReturnValue(undefined);
    expect(guard.canActivate(context({ id: 'user-1', role: UserRole.RegisteredUser }))).toBe(true);
  });
});

function context(authUser?: { id: string; role: UserRole }): ExecutionContext {
  return {
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
    switchToHttp: () => ({ getRequest: () => ({ authUser }) }),
  } as unknown as ExecutionContext;
}
