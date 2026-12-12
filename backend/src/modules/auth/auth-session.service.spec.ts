import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { AuthSessionService } from './auth-session.service';
import { hashPassword, verifyPassword } from './password-hasher';
import { AuthSession } from './schemas/auth-session.schema';
import { AccountStatus, User, UserRole } from './schemas/user.schema';
import { verifyAccessToken, verifyRefreshToken } from './auth-token.util';

describe('AuthSessionService', () => {
  const accessSecret = 'access-secret-for-tests-with-more-than-32-chars';
  const refreshSecret = 'refresh-secret-for-tests-with-more-than-32-chars';
  const accountId = '6712f8a64ed426807929a123';
  let service: AuthSessionService;
  let user: Record<string, any>;
  let users: Record<string, jest.Mock>;
  let sessions: Record<string, jest.Mock>;
  let settings: Record<string, string>;

  beforeEach(async () => {
    user = {
      _id: new Types.ObjectId(accountId),
      id: accountId,
      name: 'Amina Hassan',
      email: 'amina@example.com',
      passwordHash: await hashPassword('Travel2026'),
      role: UserRole.RegisteredUser,
      status: AccountStatus.Active,
      mustChangePassword: false,
      failedLoginAttempts: 0,
      lockUntil: null,
    };
    settings = {
      'jwt.secret': accessSecret,
      'jwt.refreshSecret': refreshSecret,
      'jwt.expiresIn': '15m',
      'jwt.refreshExpiresIn': '7d',
    };
    users = {
      findOne: jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(user) }),
      findOneAndUpdate: jest.fn().mockReturnValue({
        select: jest.fn().mockResolvedValue({ failedLoginAttempts: 1 }),
      }),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      findById: jest.fn().mockImplementation(() => Object.assign(user, {
        select: jest.fn().mockResolvedValue(user),
      })),
    };
    sessions = {
      create: jest.fn().mockImplementation(async (record) => ({
        ...record,
        _id: record._id,
        id: record._id.toString(),
        expiresAt: record.expiresAt,
      })),
      findOneAndUpdate: jest.fn().mockImplementation(async (filter, update) => ({
        _id: new Types.ObjectId(filter._id),
        id: filter._id,
        userId: new Types.ObjectId(filter.userId),
        expiresAt: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000),
        update,
      })),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
      updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    const config = { get: jest.fn((key: string) => settings[key]) };
    service = new AuthSessionService(
      config as unknown as ConfigService,
      users as unknown as Model<User>,
      sessions as unknown as Model<AuthSession>,
    );
  });

  it.each(Object.values(UserRole))('logs in a %s and issues signed cookies only as tokens', async (role) => {
    user.role = role;
    const result = await service.login(validCredentials());

    expect(result.user).toEqual({
      id: accountId,
      name: 'Amina Hassan',
      email: 'amina@example.com',
      role,
      mustChangePassword: false,
    });
    expect(result.accessToken).toBeDefined();
    expect(result.refreshToken).toBeDefined();
    expect(verifyAccessToken(result.accessToken, accessSecret).role).toBe(role);
    expect(verifyRefreshToken(result.refreshToken, refreshSecret).sub).toBe(accountId);
    expect(JSON.stringify(result.user)).not.toMatch(/accessToken|refreshToken|passwordHash|refreshTokenHash/i);
    expect(sessions.create.mock.calls[0][0].refreshTokenHash).not.toBe(result.refreshToken);
  });

  it('normalizes email, resets failed attempts after success, and records a new session', async () => {
    user.failedLoginAttempts = 4;
    const result = await service.login({ ...validCredentials(), email: ' AMINA@EXAMPLE.COM ' });

    expect(users.findOne).toHaveBeenCalledWith({ email: 'amina@example.com' });
    expect(users.updateOne).toHaveBeenCalledWith(
      { _id: user._id },
      { $set: { failedLoginAttempts: 0, lockUntil: null } },
    );
    expect(result.user.email).toBe('amina@example.com');
  });

  it('preserves a validated application route after successful login', async () => {
    const result = await service.login({
      ...validCredentials(),
      returnTo: ' /flight-bookings/hold?flightId=flight-1 ',
    });

    expect(result.returnTo).toBe('/flight-bookings/hold?flightId=flight-1');
  });

  it('rejects an invalid return route before authenticating or creating a session', async () => {
    await expect(service.login({
      ...validCredentials(),
      returnTo: 'https://evil.example/phish',
    })).rejects.toMatchObject({ status: 400 });
    expect(users.findOne).not.toHaveBeenCalled();
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('does not preserve or execute a return action after failed login', async () => {
    await expect(service.login({
      ...validCredentials(),
      password: 'WrongPass1',
      returnTo: '/posts/new',
    })).rejects.toMatchObject({ message: 'Invalid email or password' });
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('uses the same generic response for unknown email and wrong password', async () => {
    users.findOne.mockReturnValueOnce({ select: jest.fn().mockResolvedValue(null) });
    await expect(service.login(validCredentials())).rejects.toMatchObject({
      message: 'Invalid email or password',
    });

    user.passwordHash = await hashPassword('AnotherPass2');
    await expect(service.login(validCredentials())).rejects.toMatchObject({
      message: 'Invalid email or password',
    });
    expect(users.findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it('treats a missing or malformed stored password hash as invalid credentials', async () => {
    user.passwordHash = undefined;
    await expect(service.login(validCredentials())).rejects.toMatchObject({
      message: 'Invalid email or password',
    });
    expect(users.findOneAndUpdate).toHaveBeenCalledTimes(1);
  });

  it('locks the account after the fifth failed attempt', async () => {
    let failedAttempts = 0;
    users.findOneAndUpdate.mockImplementation((_filter, update) => {
      expect(update).toEqual({ $inc: { failedLoginAttempts: 1 } });
      return {
        select: jest.fn().mockResolvedValue({
          failedLoginAttempts: ++failedAttempts,
        }),
      };
    });

    for (let attempt = 1; attempt < 5; attempt += 1) {
      await expect(
        service.login({ ...validCredentials(), password: 'WrongPass1' }),
      ).rejects.toMatchObject({ message: 'Invalid email or password' });
    }
    await expect(
      service.login({ ...validCredentials(), password: 'WrongPass1' }),
    ).rejects.toMatchObject({ status: 429 });
    expect(failedAttempts).toBe(5);
    const lockUpdate = users.updateOne.mock.calls[0];
    expect(lockUpdate[0]).toEqual(
      expect.objectContaining({ failedLoginAttempts: { $gte: 5 } }),
    );
    const lockUntil = lockUpdate[1].$set.lockUntil as Date;
    expect(lockUntil.getTime() - Date.now()).toBeGreaterThan(14 * 60 * 1000);
    expect(lockUntil.getTime() - Date.now()).toBeLessThanOrEqual(15 * 60 * 1000);
  });

  it('rejects a locked account before checking credentials', async () => {
    user.lockUntil = new Date(Date.now() + 60_000);
    await expect(service.login(validCredentials())).rejects.toMatchObject({ status: 429 });
    expect(users.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it.each([
    [AccountStatus.Suspended, 'Account suspended'],
    [AccountStatus.Deactivated, 'Account deactivated'],
  ])('blocks a correctly authenticated account in %s status', async (status, message) => {
    user.status = status;
    await expect(service.login(validCredentials())).rejects.toMatchObject({ message });
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('rotates refresh tokens and rejects reuse of a revoked token', async () => {
    const first = await service.login(validCredentials());
    const firstPayload = verifyRefreshToken(first.refreshToken, refreshSecret);
    const second = await service.refresh(first.refreshToken);

    expect(second.refreshToken).not.toBe(first.refreshToken);
    expect(verifyRefreshToken(second.refreshToken, refreshSecret).jti).not.toBe(firstPayload.jti);
    expect(sessions.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ _id: firstPayload.sid, userId: accountId }),
      expect.objectContaining({ $set: expect.objectContaining({ refreshTokenHash: expect.any(String) }) }),
      { returnDocument: 'after' },
    );

    sessions.findOneAndUpdate.mockResolvedValueOnce(null);
    await expect(service.refresh(first.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('revokes the stored refresh-token hash on logout', async () => {
    const result = await service.login(validCredentials());
    await expect(service.logout(result.refreshToken)).resolves.toEqual({
      message: 'Logged out successfully',
    });
    const [filter] = sessions.updateOne.mock.calls[0];
    expect(filter.refreshTokenHash).not.toBe(result.refreshToken);
    expect(filter.revokedAt).toBeNull();

    sessions.findOneAndUpdate.mockResolvedValueOnce(null);
    await expect(service.refresh(result.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('changes the authenticated account password to a salted hash and revokes sessions', async () => {
    const previousHash = user.passwordHash;
    await expect(service.changePassword(accountId, {
      currentPassword: 'Travel2026',
      newPassword: 'NewTravel2027',
    })).resolves.toEqual({
      message: 'Password changed successfully. Please log in again.',
    });

    const savedHash = users.updateOne.mock.calls[0][1].$set.passwordHash as string;
    expect(savedHash).toMatch(/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    expect(savedHash).not.toBe(previousHash);
    expect(savedHash).not.toContain('NewTravel2027');
    expect(users.updateOne).toHaveBeenCalledWith(
      { _id: user._id },
      { $set: { passwordHash: savedHash, mustChangePassword: false } },
    );
    expect(sessions.updateMany).toHaveBeenCalledWith(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: expect.any(Date) } },
    );
    expect(await verifyPassword('NewTravel2027', savedHash)).toBe(true);
    expect(await verifyPassword('Travel2026', savedHash)).toBe(false);
    expect(JSON.stringify({ message: 'Password changed successfully. Please log in again.' }))
      .not.toMatch(/passwordHash|NewTravel2027|Travel2026/);
  });

  it('rejects an incorrect current password without updating the account or sessions', async () => {
    await expect(service.changePassword(accountId, {
      currentPassword: 'WrongPass1',
      newPassword: 'NewTravel2027',
    })).rejects.toMatchObject({ message: 'Current password is incorrect' });
    expect(users.updateOne).not.toHaveBeenCalled();
    expect(sessions.updateMany).not.toHaveBeenCalled();
  });

  it('rejects access after the session has been idle for 30 minutes', async () => {
    const result = await service.login(validCredentials());
    sessions.findOneAndUpdate.mockResolvedValueOnce(null);
    await expect(service.authenticateAccessToken(result.accessToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(sessions.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        lastActivityAt: { $gt: expect.any(Date) },
      }),
      { $set: { lastActivityAt: expect.any(Date) } },
      { returnDocument: 'after' },
    );
    const idleCutoff = sessions.findOneAndUpdate.mock.calls[0][0].lastActivityAt.$gt as Date;
    expect(Date.now() - idleCutoff.getTime()).toBeGreaterThanOrEqual(30 * 60 * 1000);
    expect(Date.now() - idleCutoff.getTime()).toBeLessThan(30 * 60 * 1000 + 1000);
  });

  it('accepts a valid access token and returns only the permitted user profile', async () => {
    const result = await service.login(validCredentials());
    await expect(service.authenticateAccessToken(result.accessToken)).resolves.toEqual({
      id: accountId,
      name: 'Amina Hassan',
      email: 'amina@example.com',
      role: UserRole.RegisteredUser,
      mustChangePassword: false,
    });
    expect(sessions.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ userId: accountId, revokedAt: null }),
      { $set: { lastActivityAt: expect.any(Date) } },
      { returnDocument: 'after' },
    );
  });

  it('reports a forced password change at login', async () => {
    user.mustChangePassword = true;

    const result = await service.login(validCredentials());

    expect(result.user.mustChangePassword).toBe(true);
    expect(JSON.stringify(result.user)).not.toMatch(/accessToken|refreshToken|passwordHash|refreshTokenHash/i);
  });

  it('clears the forced password-change flag after a valid password change', async () => {
    user.mustChangePassword = true;

    await service.changePassword(accountId, {
      currentPassword: 'Travel2026',
      newPassword: 'NewTravel2027',
    });

    expect(users.updateOne).toHaveBeenCalledWith(
      { _id: user._id },
      { $set: { passwordHash: expect.any(String), mustChangePassword: false } },
    );
  });

  it.each([
    ['development', false],
    ['production', true],
  ] as const)('sets cookies for NODE_ENV=%s with Secure=%s', (environment, secure) => {
    const original = process.env.NODE_ENV;
    process.env.NODE_ENV = environment;
    try {
      expect(service.getCookieOptions(60)).toEqual({
        httpOnly: true,
        secure,
        sameSite: 'strict',
        path: '/api',
        maxAge: 60_000,
      });
      expect(service.getClearCookieOptions()).toEqual({
        httpOnly: true,
        secure,
        sameSite: 'strict',
        path: '/api',
      });
    } finally {
      if (original === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = original;
    }
  });
});

function validCredentials() {
  return { email: 'amina@example.com', password: 'Travel2026' };
}
