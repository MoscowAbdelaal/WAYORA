import {
  ExecutionContext,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Model } from 'mongoose';
import { EmailVerifiedGuard } from './email-verified.guard';
import { User } from './schemas/user.schema';

describe('EmailVerifiedGuard', () => {
  let guard: EmailVerifiedGuard;
  let users: {
    findById: jest.Mock;
  };

  const request = {
    authUser: {
      id: 'user-1',
    },
  };

  beforeEach(() => {
    users = {
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockResolvedValue({
          emailVerified: true,
        }),
      }),
    };

    guard = new EmailVerifiedGuard(
      users as unknown as Model<User>,
    );
  });

  function createContext(): ExecutionContext {
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as unknown as ExecutionContext;
  }

  it('allows users with verified email addresses', async () => {
    await expect(
      guard.canActivate(createContext()),
    ).resolves.toBe(true);

    expect(users.findById).toHaveBeenCalledWith('user-1');
  });

  it('blocks users with unverified email addresses', async () => {
    users.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue({
        emailVerified: false,
      }),
    });

    await expect(
      guard.canActivate(createContext()),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('blocks users whose accounts no longer exist', async () => {
    users.findById.mockReturnValue({
      select: jest.fn().mockResolvedValue(null),
    });

    await expect(
      guard.canActivate(createContext()),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('fails safely when the database is unavailable', async () => {
    const guardWithoutDatabase = new EmailVerifiedGuard();

    await expect(
      guardWithoutDatabase.canActivate(createContext()),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});