import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { verifyPassword } from '../auth/password-hasher';
import { User, UserRole } from '../auth/schemas/user.schema';
import { AdminPasswordResetService } from './admin-password-reset.service';
import { AdminPasswordResetDto } from './dto/admin-password-reset.dto';

describe('AdminPasswordResetService', () => {
  let service: AdminPasswordResetService;
  let users: Record<string, jest.Mock>;
  let target: { _id: Types.ObjectId; role: UserRole } | null;
  const targetId = '6712f8a64ed426807929a123';

  beforeEach(() => {
    target = { _id: new Types.ObjectId(targetId), role: UserRole.RegisteredUser };
    users = {
      findById: jest.fn(() => ({ select: jest.fn().mockResolvedValue(target) })),
      updateOne: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    };
    service = new AdminPasswordResetService(users as unknown as Model<User>);
  });

  it.each([
    UserRole.RegisteredUser,
    UserRole.HotelModerator,
    UserRole.AirlineModerator,
  ])('sets a temporary password for a %s and requires a forced change', async (role) => {
    if (target) target.role = role;
    const input = Object.assign(new AdminPasswordResetDto(), {
      temporaryPassword: 'TempPass2026',
    });

    const result = await service.resetPassword(targetId, input);

    expect(users.findById).toHaveBeenCalledWith(targetId);
    expect(users.updateOne).toHaveBeenCalledWith(
      { _id: target?._id, role },
      { $set: {
        passwordHash: expect.any(String),
        mustChangePassword: true,
        failedLoginAttempts: 0,
        lockUntil: null,
      } },
    );
    const savedHash = users.updateOne.mock.calls[0][1].$set.passwordHash as string;
    expect(savedHash).toMatch(/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    expect(savedHash).not.toContain('TempPass2026');
    expect(await verifyPassword('TempPass2026', savedHash)).toBe(true);
    expect(result.message).toContain('must change it after logging in');
    expect(JSON.stringify(result)).not.toMatch(/TempPass2026|passwordHash|scrypt/i);
  });

  it('rejects administrator accounts as targets', async () => {
    if (target) target.role = UserRole.Administrator;

    await expect(service.resetPassword(targetId, inputPassword()))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(users.updateOne).not.toHaveBeenCalled();
  });

  it('returns not found for a missing target account', async () => {
    target = null;

    await expect(service.resetPassword(targetId, inputPassword()))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(users.updateOne).not.toHaveBeenCalled();
  });

  it('rejects malformed target IDs before querying the model', async () => {
    await expect(service.resetPassword('not-an-id', inputPassword()))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(users.findById).not.toHaveBeenCalled();
  });
});

function inputPassword() {
  return Object.assign(new AdminPasswordResetDto(), { temporaryPassword: 'TempPass2026' });
}
