import { BadRequestException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UserProfileService } from './user-profile.service';

describe('UserProfileService', () => {
  const userId = '6712f8a64ed426807929a123';
  let service: UserProfileService;
  let users: Record<string, jest.Mock>;
  let user: Record<string, unknown>;

  beforeEach(() => {
    user = {
      _id: new Types.ObjectId(userId),
      name: 'Amina Hassan',
      email: 'amina@example.com',
      phoneNumber: '+201012345678',
      preferredCurrency: 'EGP',
      role: 'Registered User',
      status: 'Active',
      passwordHash: 'sensitive-hash',
    };
    users = {
      findById: jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(user) }),
      findByIdAndUpdate: jest.fn().mockReturnValue({ select: jest.fn().mockResolvedValue(user) }),
    };
    service = new UserProfileService(users as unknown as Model<User>);
  });

  it('returns only the authenticated user profile without sensitive fields', async () => {
    const profile = await service.getCurrentProfile(userId);
    expect(users.findById).toHaveBeenCalledWith(userId);
    expect(profile).toEqual({
      id: userId,
      name: 'Amina Hassan',
      email: 'amina@example.com',
      phoneNumber: '+201012345678',
      preferredCurrency: 'EGP',
      role: 'Registered User',
    });
    expect(JSON.stringify(profile)).not.toMatch(/passwordHash|status|failedLoginAttempts/);
  });

  it('updates only permitted profile fields for the authenticated account', async () => {
    const input = Object.assign(new UpdateProfileDto(), {
      name: 'New Name',
      phoneNumber: '+201055512345',
      preferredCurrency: 'USD',
    });
    const profile = await service.updateCurrentProfile(userId, input);

    expect(users.findByIdAndUpdate).toHaveBeenCalledWith(
      userId,
      { $set: { name: 'New Name', phoneNumber: '+201055512345', preferredCurrency: 'USD' } },
      { new: true, runValidators: true },
    );
    expect(profile).toEqual(expect.objectContaining({
      id: userId,
      name: 'Amina Hassan',
      phoneNumber: '+201012345678',
      preferredCurrency: 'EGP',
    }));
    expect(JSON.stringify(users.findByIdAndUpdate.mock.calls[0][1])).not.toMatch(/role|status|password/);
  });

  it('rejects an empty update without writing to the database', async () => {
    await expect(service.updateCurrentProfile(userId, new UpdateProfileDto()))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(users.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('returns not found for a missing profile', async () => {
    users.findByIdAndUpdate.mockReturnValueOnce({ select: jest.fn().mockResolvedValue(null) });
    await expect(service.updateCurrentProfile(userId, Object.assign(new UpdateProfileDto(), { name: 'Amina' })))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('requires database configuration', async () => {
    await expect(new UserProfileService().getCurrentProfile(userId))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
