import { AuthController } from './auth.controller';
import { AuthSessionService } from './auth-session.service';
import { AuthService } from './auth.service';
import { UserRole } from './schemas/user.schema';

describe('AuthController session endpoints', () => {
  let controller: AuthController;
  let sessions: {
    login: jest.Mock;
    refresh: jest.Mock;
    logout: jest.Mock;
    changePassword: jest.Mock;
    getCookieOptions: jest.Mock;
    getClearCookieOptions: jest.Mock;
  };
  let response: {
    cookie: jest.Mock;
    clearCookie: jest.Mock;
  };

  beforeEach(() => {
    sessions = {
      login: jest.fn(),
      refresh: jest.fn(),
      logout: jest.fn().mockResolvedValue({ message: 'Logged out successfully' }),
      changePassword: jest.fn().mockResolvedValue({
        message: 'Password changed successfully. Please log in again.',
      }),
      getCookieOptions: jest.fn((seconds) => ({
        httpOnly: true,
        secure: false,
        sameSite: 'strict',
        path: '/api',
        maxAge: seconds * 1000,
      })),
      getClearCookieOptions: jest.fn(() => ({
        httpOnly: true,
        secure: false,
        sameSite: 'strict',
        path: '/api',
      })),
    };
    response = { cookie: jest.fn(), clearCookie: jest.fn() };
    controller = new AuthController(
      {} as AuthService,
      sessions as unknown as AuthSessionService,
    );
  });

  it('sets httpOnly cookies and excludes access and refresh tokens from login JSON', async () => {
    const user = publicUser();
    sessions.login.mockResolvedValue({
      user,
      accessToken: 'access.jwt.token',
      refreshToken: 'refresh.jwt.token',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 604800,
    });

    const result = await controller.login(
      { email: user.email, password: 'Travel2026' },
      response as never,
    );

    expect(result).toEqual(user);
    expect(JSON.stringify(result)).not.toMatch(/accessToken|refreshToken|passwordHash|refreshTokenHash/i);
    expect(response.cookie).toHaveBeenNthCalledWith(
      1,
      'access_token',
      'access.jwt.token',
      expect.objectContaining({ httpOnly: true, sameSite: 'strict', path: '/api' }),
    );
    expect(response.cookie).toHaveBeenNthCalledWith(
      2,
      'refresh_token',
      'refresh.jwt.token',
      expect.objectContaining({ httpOnly: true, sameSite: 'strict', path: '/api' }),
    );
  });

  it('rotates cookies on refresh and clears them after logout', async () => {
    const user = publicUser();
    sessions.refresh.mockResolvedValue({
      user,
      accessToken: 'new.access.jwt',
      refreshToken: 'new.refresh.jwt',
      accessTokenTtlSeconds: 900,
      refreshTokenTtlSeconds: 500,
    });
    const request = { headers: { cookie: 'refresh_token=old.refresh.jwt' } };

    const result = await controller.refresh(request as never, response as never);
    expect(result).toEqual(user);
    expect(sessions.refresh).toHaveBeenCalledWith('old.refresh.jwt');
    expect(response.cookie).toHaveBeenCalledWith(
      'refresh_token',
      'new.refresh.jwt',
      expect.any(Object),
    );

    await expect(controller.logout(request as never, response as never)).resolves.toEqual({
      message: 'Logged out successfully',
    });
    expect(sessions.logout).toHaveBeenCalledWith('old.refresh.jwt');
    expect(response.clearCookie).toHaveBeenCalledWith('access_token', expect.any(Object));
    expect(response.clearCookie).toHaveBeenCalledWith('refresh_token', expect.any(Object));
  });

  it('returns only the authenticated principal from /auth/me', () => {
    const principal = publicUser();
    expect(controller.getCurrentUser({ authUser: principal } as never)).toEqual(principal);
  });

  it('changes only the authenticated principal password and clears auth cookies', async () => {
    const principal = publicUser();
    const result = await controller.changePassword(
      { authUser: principal } as never,
      { currentPassword: 'Travel2026', newPassword: 'NewTravel2027' },
      response as never,
    );
    expect(sessions.changePassword).toHaveBeenCalledWith(principal.id, {
      currentPassword: 'Travel2026',
      newPassword: 'NewTravel2027',
    });
    expect(result).toEqual({ message: 'Password changed successfully. Please log in again.' });
    expect(JSON.stringify(result)).not.toMatch(/passwordHash|NewTravel2027|Travel2026/);
    expect(response.clearCookie).toHaveBeenCalledWith('access_token', expect.any(Object));
    expect(response.clearCookie).toHaveBeenCalledWith('refresh_token', expect.any(Object));
  });
});

function publicUser() {
  return {
    id: 'user-1',
    name: 'Amina Hassan',
    email: 'amina@example.com',
    role: UserRole.RegisteredUser,
    emailVerified: false,
    mustChangePassword: false,
  };
}
