import { UnauthorizedException } from '@nestjs/common';
import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from './auth-token.util';
import { UserRole } from './schemas/user.schema';

describe('authentication token utilities', () => {
  const secret = 'test-secret-with-at-least-32-characters';
  const now = 1_800_000_000;

  it('verifies a signed access token and rejects modified or expired tokens', () => {
    const token = signAccessToken(
      { sub: 'user-1', sid: 'session-1', role: UserRole.Administrator, iat: now, exp: now + 60 },
      secret,
    );
    expect(verifyAccessToken(token, secret, now)).toMatchObject({
      sub: 'user-1',
      role: UserRole.Administrator,
    });
    expect(() => verifyAccessToken(`${token.slice(0, -1)}x`, secret, now)).toThrow(
      UnauthorizedException,
    );
    expect(() => verifyAccessToken(token, secret, now + 60)).toThrow(
      UnauthorizedException,
    );
  });

  it('verifies a refresh token signature, expiry, and token identifier', () => {
    const token = signRefreshToken(
      { sub: 'user-1', sid: 'session-1', jti: 'rotation-1', iat: now, exp: now + 60 },
      secret,
    );
    expect(verifyRefreshToken(token, secret, now).jti).toBe('rotation-1');
    expect(() => verifyRefreshToken(token, 'different-secret-of-length-at-least-32', now)).toThrow(
      UnauthorizedException,
    );
    expect(() => verifyRefreshToken(token, secret, now + 60)).toThrow(
      UnauthorizedException,
    );
  });
});
