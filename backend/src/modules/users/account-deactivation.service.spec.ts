import { ConflictException, ForbiddenException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { AuthSession } from '../auth/schemas/auth-session.schema';
import { AccountStatus, User, UserRole } from '../auth/schemas/user.schema';
import { DeactivateAccountDto } from './dto/deactivate-account.dto';
import { AccountDeactivationService } from './account-deactivation.service';
import { UpcomingConfirmedBookingChecker } from './deactivation-integration';

describe('AccountDeactivationService', () => {
  const userId = '6712f8a64ed426807929a123';
  let service: AccountDeactivationService;
  let user: Record<string, any>;
  let users: Record<string, jest.Mock>;
  let sessions: Record<string, jest.Mock>;
  let bookings: { hasUpcomingConfirmedBooking: jest.Mock };

  beforeEach(() => {
    user = {
      _id: new Types.ObjectId(userId),
      role: UserRole.RegisteredUser,
      status: AccountStatus.Active,
    };
    users = {
      findById: jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(user) }),
      updateOne: jest.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    sessions = { updateMany: jest.fn().mockResolvedValue({ modifiedCount: 1 }) };
    bookings = { hasUpcomingConfirmedBooking: jest.fn().mockResolvedValue(false) };
    service = new AccountDeactivationService(
      users as unknown as Model<User>,
      sessions as unknown as Model<AuthSession>,
      bookings as unknown as UpcomingConfirmedBookingChecker,
    );
  });

  it('deactivates only the authenticated registered account and revokes its sessions', async () => {
    await expect(service.deactivate(userId, confirmed())).resolves.toEqual({
      message: 'Account deactivated successfully',
    });

    expect(users.findById).toHaveBeenCalledWith(userId);
    expect(bookings.hasUpcomingConfirmedBooking).toHaveBeenCalledWith(userId, expect.any(Date));
    expect(users.updateOne).toHaveBeenCalledWith(
      {
        _id: user._id,
        role: UserRole.RegisteredUser,
        $or: [
          { status: AccountStatus.Active },
          { status: { $exists: false } },
        ],
      },
      { $set: { status: AccountStatus.Deactivated } },
    );
    expect(sessions.updateMany).toHaveBeenCalledWith(
      { userId: user._id, revokedAt: null },
      { $set: { revokedAt: expect.any(Date) } },
    );
  });

  it('blocks deactivation while an upcoming confirmed booking exists and does not mutate records', async () => {
    bookings.hasUpcomingConfirmedBooking.mockResolvedValue(true);
    await expect(service.deactivate(userId, confirmed())).rejects.toBeInstanceOf(ConflictException);
    expect(users.updateOne).not.toHaveBeenCalled();
    expect(sessions.updateMany).not.toHaveBeenCalled();
  });

  it('requires explicit confirmation', async () => {
    await expect(service.deactivate(userId, { confirmDeactivation: false }))
      .rejects.toBeInstanceOf(ConflictException);
    expect(users.findById).not.toHaveBeenCalled();
    expect(bookings.hasUpcomingConfirmedBooking).not.toHaveBeenCalled();
  });

  it('rejects accounts outside the registered-user role', async () => {
    user.role = UserRole.Administrator;
    await expect(service.deactivate(userId, confirmed())).rejects.toBeInstanceOf(ForbiddenException);
    expect(bookings.hasUpcomingConfirmedBooking).not.toHaveBeenCalled();
    expect(users.updateOne).not.toHaveBeenCalled();
  });

  it('rejects missing or non-active accounts', async () => {
    users.findById.mockReturnValueOnce({ select: jest.fn().mockResolvedValue(null) });
    await expect(service.deactivate(userId, confirmed())).rejects.toBeInstanceOf(NotFoundException);

    user.status = AccountStatus.Deactivated;
    await expect(service.deactivate(userId, confirmed())).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not proceed when booking integrations have not been connected', async () => {
    const notIntegrated = new AccountDeactivationService(
      users as unknown as Model<User>,
      sessions as unknown as Model<AuthSession>,
    );
    await expect(notIntegrated.deactivate(userId, confirmed()))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(users.updateOne).not.toHaveBeenCalled();
  });

  it('requires database persistence', async () => {
    await expect(new AccountDeactivationService().deactivate(userId, confirmed()))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

function confirmed(): DeactivateAccountDto {
  return { confirmDeactivation: true };
}
