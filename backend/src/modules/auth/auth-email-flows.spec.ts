import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { Model } from 'mongoose';
import { AuthService } from './auth.service';
import { AuthSession } from './schemas/auth-session.schema';
import { User } from './schemas/user.schema';

describe('AuthService email verification and password reset', () => {
  const user = {
    _id: 'user-123',
    email: 'amina@example.com',
    name: 'Amina Hassan',
    emailVerified: false,
  };

  it('rejects an invalid verification token', async () => {
  users.updateOne.mockResolvedValueOnce({ modifiedCount: 0 });

  await expect(
    service.verifyEmail('a'.repeat(64)),
  ).rejects.toBeInstanceOf(BadRequestException);
  });

  let users: {
    findOne: jest.Mock;
    updateOne: jest.Mock;
  };
  let sessions: { updateMany: jest.Mock };
  let mailer: {
    sendVerificationEmail: jest.Mock;
    sendPasswordResetEmail: jest.Mock;
  };
  let service: AuthService;

  beforeEach(() => {
    users = {
      findOne: jest.fn().mockResolvedValue(user),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    sessions = { updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }) };
    mailer = {
      sendVerificationEmail: jest.fn().mockResolvedValue(true),
      sendPasswordResetEmail: jest.fn().mockResolvedValue(true),
    };
    service = new AuthService(
      users as unknown as Model<User>,
      mailer as never,
      sessions as unknown as Model<AuthSession>,
    );
  });

  it('stores only a hash of the verification token and verifies it once', async () => {
    await service.resendVerificationEmail(user.email);
    const token = mailer.sendVerificationEmail.mock.calls[0][2] as string;
    const update = users.updateOne.mock.calls[0][1];

    expect(token).toMatch(/^[a-f\d]{64}$/);
    expect(update.$set.emailVerificationTokenHash).toBe(
      createHash('sha256').update(token).digest('hex'),
    );
    expect(update.$set.emailVerificationTokenHash).not.toBe(token);
    expect(update.$set.emailVerificationExpiresAt.getTime()).toBeGreaterThan(Date.now());

    await service.verifyEmail(token);
    expect(users.updateOne.mock.calls[1][0].emailVerificationTokenHash).toBe(
      createHash('sha256').update(token).digest('hex'),
    );
    expect(users.updateOne.mock.calls[1][1].$set.emailVerified).toBe(true);
  });
  it('rejects an invalid verification token', async () => {
  users.updateOne.mockResolvedValueOnce({ modifiedCount: 0 });

  await expect(
      service.verifyEmail('a'.repeat(64)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects an expired verification token', async () => {
  users.updateOne.mockResolvedValueOnce({ modifiedCount: 0 });

  await expect(
    service.verifyEmail('b'.repeat(64)),
  ).rejects.toBeInstanceOf(BadRequestException);

  expect(users.updateOne).toHaveBeenCalledWith(
    expect.objectContaining({
      emailVerificationTokenHash: createHash('sha256')
        .update('b'.repeat(64))
        .digest('hex'),
        emailVerificationExpiresAt: {
          $gt: expect.any(Date),
        },
        emailVerified: false,
      }),
      expect.any(Object),
    );
  });
  
  it('does not allow a verification token to be used twice', async () => {
  users.updateOne
    .mockResolvedValueOnce({ modifiedCount: 1 })
    .mockResolvedValueOnce({ modifiedCount: 0 });

  const token = 'c'.repeat(64);

  await expect(service.verifyEmail(token)).resolves.toEqual({
    message: 'Email address verified successfully',
  });

  await expect(
    service.verifyEmail(token),
  ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('returns the same password-reset response and stores a hashed 30-minute token', async () => {
    const result = await service.requestPasswordReset(user.email);
    const token = mailer.sendPasswordResetEmail.mock.calls[0][2] as string;
    const update = users.updateOne.mock.calls[0][1];
    const expiry = update.$set.passwordResetExpiresAt as Date;

    expect(result.message).toBe(
      'If an account exists for that email address, a password-reset link will be sent.',
    );
    expect(update.$set.passwordResetTokenHash).toBe(
      createHash('sha256').update(token).digest('hex'),
    );
    expect(update.$set.passwordResetTokenHash).not.toBe(token);
    expect(expiry.getTime()).toBeGreaterThan(Date.now() + 29 * 60 * 1000);
    expect(expiry.getTime()).toBeLessThanOrEqual(Date.now() + 30 * 60 * 1000);
  });

  it('consumes a reset token and revokes the user sessions', async () => {
    const token = 'a'.repeat(64);
    await service.resetPassword(token, 'NewTravel2027');

    expect(users.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({
        _id: user._id,
        passwordResetTokenHash: createHash('sha256').update(token).digest('hex'),
        passwordResetExpiresAt: expect.objectContaining({ $gt: expect.any(Date) }),
      }),
      expect.objectContaining({
        $set: expect.objectContaining({
          passwordHash: expect.stringMatching(/^scrypt\$/),
          mustChangePassword: false,
        }),
        $unset: expect.objectContaining({ passwordResetTokenHash: 1 }),
      }),
    );
    expect(sessions.updateMany).toHaveBeenCalledWith(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: expect.any(Date) } },
    );
  });

  it('rejects invalid or expired reset tokens without updating the password', async () => {
    users.findOne.mockResolvedValue(null);
    await expect(service.resetPassword('b'.repeat(64), 'NewTravel2027'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(users.updateOne).not.toHaveBeenCalled();
    expect(sessions.updateMany).not.toHaveBeenCalled();
  });

  it('does not reveal whether an email exists when requesting a reset', async () => {
    users.findOne.mockResolvedValue(null);
    const result = await service.requestPasswordReset('missing@example.com');

    expect(result.message).toBe(
      'If an account exists for that email address, a password-reset link will be sent.',
    );
    expect(mailer.sendPasswordResetEmail).not.toHaveBeenCalled();
  });
});
