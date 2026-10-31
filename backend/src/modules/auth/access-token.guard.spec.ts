import { UnauthorizedException } from '@nestjs/common';
import { AccessTokenGuard } from './access-token.guard';
import { AuthSessionService } from './auth-session.service';
import { UserRole } from './schemas/user.schema';

describe('AccessTokenGuard', () => {
  const principal = {
    id: 'user-1',
    name: 'Amina Hassan',
    email: 'amina@example.com',
    role: UserRole.RegisteredUser,
  };
  let authenticateAccessToken: jest.Mock;
  let guard: AccessTokenGuard;

  beforeEach(() => {
    authenticateAccessToken = jest.fn().mockResolvedValue(principal);
    guard = new AccessTokenGuard({
      authenticateAccessToken,
    } as unknown as AuthSessionService);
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
});

function makeContext(request: object) {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
  } as never;
}
