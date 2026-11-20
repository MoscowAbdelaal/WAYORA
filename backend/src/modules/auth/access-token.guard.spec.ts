import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccessTokenGuard } from './access-token.guard';
import { AuthSessionService } from './auth-session.service';
import { UserRole } from './schemas/user.schema';
import { ALLOW_FORCED_PASSWORD_CHANGE } from './allow-forced-password-change.decorator';

describe('AccessTokenGuard', () => {
  const principal = {
    id: 'user-1',
    name: 'Amina Hassan',
    email: 'amina@example.com',
    role: UserRole.RegisteredUser,
    emailVerified: false,
    mustChangePassword: false,
  };
  let authenticateAccessToken: jest.Mock;
  let reflector: { getAllAndOverride: jest.Mock };
  let guard: AccessTokenGuard;

  beforeEach(() => {
    authenticateAccessToken = jest.fn().mockResolvedValue(principal);
    reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) };
    guard = new AccessTokenGuard({
      authenticateAccessToken,
    } as unknown as AuthSessionService, reflector as unknown as Reflector);
  });

  it('rejects missing access cookies', async () => {
    const context = makeContext({ headers: {} });
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(authenticateAccessToken).not.toHaveBeenCalled();
  });

  it('validates the access cookie and attaches the permitted profile', async () => {
    const request = { headers: { cookie: 'access_token=header.payload.signature' } };
    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);
    expect(authenticateAccessToken).toHaveBeenCalledWith('header.payload.signature');
    expect(request).toHaveProperty('authUser', principal);
  });

  it('blocks temporary-password sessions from normal protected routes', async () => {
    authenticateAccessToken.mockResolvedValueOnce({ ...principal, mustChangePassword: true });
    const request = { headers: { cookie: 'access_token=temporary-session' } };

    await expect(guard.canActivate(makeContext(request))).rejects.toBeInstanceOf(ForbiddenException);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
      ALLOW_FORCED_PASSWORD_CHANGE,
      [expect.any(Function), expect.any(Function)],
    );
  });

  it('allows the explicit password-change route for temporary-password sessions', async () => {
    authenticateAccessToken.mockResolvedValueOnce({ ...principal, mustChangePassword: true });
    reflector.getAllAndOverride.mockReturnValueOnce(true);
    const request = { headers: { cookie: 'access_token=temporary-session' } };

    await expect(guard.canActivate(makeContext(request))).resolves.toBe(true);
    expect(request).toHaveProperty('authUser.mustChangePassword', true);
  });
});

function makeContext(request: object) {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => function handler() {},
    getClass: () => class Controller {},
  } as unknown as ExecutionContext;
}
