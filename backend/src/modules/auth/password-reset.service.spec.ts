import { BadRequestException } from '@nestjs/common';
import { Model } from 'mongoose';
import { AuthService } from './auth.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { AuthSession } from './schemas/auth-session.schema';
import { User } from './schemas/user.schema';

describe('AuthService password reset', () => {
  let service: AuthService;
  let users: Record<string, jest.Mock>;
  let sessions: Record<string, jest.Mock>;
  let emailDelivery: { sendPasswordReset: jest.Mock };

  beforeEach(() => {
    const account = { _id: 'user-1', name: 'Amina', email: 'amina@example.com', status: 'Active' };
    users = {
      findOne: jest.fn().mockReturnValue({
        select: jest.fn().mockResolvedValue(account),
      }),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    sessions = { updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }) };
    emailDelivery = { sendPasswordReset: jest.fn().mockResolvedValue(true) };
    service = new AuthService(
      users as unknown as Model<User>,
      sessions as unknown as Model<AuthSession>,
      emailDelivery as any,
    );
  });

  it('returns the same request response for an unknown account', async () => {
    users.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
    const input = Object.assign(new ForgotPasswordDto(), { email: 'missing@example.com' });
    await expect(service.requestPasswordReset(input)).resolves.toEqual({
      message: 'If an account exists for that email, a password reset link has been sent',
    });
    expect(emailDelivery.sendPasswordReset).not.toHaveBeenCalled();
  });

  it('stores only a token hash, sends a reset email, and invalidates old tokens by replacement', async () => {
    const input = Object.assign(new ForgotPasswordDto(), { email: ' AMINA@example.com ' });
    await service.requestPasswordReset(input);
    expect(users.updateOne).toHaveBeenCalledWith(
      { _id: 'user-1' },
      expect.objectContaining({ $set: expect.objectContaining({ passwordResetTokenHash: expect.any(String), passwordResetExpiresAt: expect.any(Date) }) }),
    );
    expect(emailDelivery.sendPasswordReset).toHaveBeenCalledWith('amina@example.com', 'Amina', expect.stringContaining('/reset-password?token='));
  });

  it('resets the password once and revokes existing sessions', async () => {
    const input = Object.assign(new ResetPasswordDto(), { token: 'a-valid-reset-token-123456', newPassword: 'NewTravel2026' });
    await expect(service.resetPassword(input)).resolves.toEqual({ message: 'Password reset successfully. Please log in again.' });
    expect(users.updateOne).toHaveBeenCalledWith(
      expect.objectContaining({ passwordResetTokenHash: expect.any(String) }),
      expect.objectContaining({ $set: expect.objectContaining({ passwordHash: expect.any(String) }), $unset: expect.any(Object) }),
    );
    expect(sessions.updateMany).toHaveBeenCalledWith({ userId: 'user-1', revokedAt: null }, expect.any(Object));
  });

  it('rejects an expired, invalid, or already-used token without changing the password', async () => {
    users.findOne.mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
    await expect(service.resetPassword(Object.assign(new ResetPasswordDto(), { token: 'a-valid-reset-token-123456', newPassword: 'NewTravel2026' })))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(users.updateOne).not.toHaveBeenCalled();
  });
});
