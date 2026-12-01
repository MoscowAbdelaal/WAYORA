import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Connection, Model, Types } from 'mongoose';
import { verifyPassword } from '../auth/password-hasher';
import { User, UserRole } from '../auth/schemas/user.schema';
import { Airline } from '../airlines/schemas/airline.schema';
import { AdminModeratorsService } from './admin-moderators.service';
import { CreateModeratorDto } from './dto/create-moderator.dto';

describe('AdminModeratorsService', () => {
  const airlineId = '6712f8a64ed426807929a456';
  const moderatorId = new Types.ObjectId('6712f8a64ed426807929a123');
  let service: AdminModeratorsService;
  let users: Record<string, jest.Mock>;
  let airlines: Record<string, jest.Mock>;
  let hotels: { findOne: jest.Mock };
  let connection: { collection: jest.Mock };
  let emailDelivery: { sendModeratorInvitation: jest.Mock };
  let createdAccount: Record<string, any>;

  beforeEach(() => {
    createdAccount = {};
    users = {
      create: jest.fn(async (record) => {
        createdAccount = {
          ...record,
          _id: moderatorId,
          status: 'Active',
          mustChangePassword: true,
        };
        return createdAccount;
      }),
    };
    airlines = { exists: jest.fn().mockResolvedValue({ _id: airlineId }) };
    hotels = { findOne: jest.fn().mockResolvedValue({ _id: new Types.ObjectId(airlineId) }) };
    connection = { collection: jest.fn().mockReturnValue(hotels) };
    emailDelivery = { sendModeratorInvitation: jest.fn().mockResolvedValue(true) };
    service = new AdminModeratorsService(
      users as unknown as Model<User>,
      airlines as unknown as Model<Airline>,
      connection as unknown as Connection,
      emailDelivery as any,
    );
  });

  it('sends an invitation email without exposing the temporary password in the API response', async () => {
    const result = await service.createModerator(input());

    expect(emailDelivery.sendModeratorInvitation).toHaveBeenCalledWith({
      to: 'amina.moderator@example.com',
      name: 'Amina Hassan',
      temporaryPassword: 'TempPass2026',
    });
    expect(JSON.stringify(result)).not.toContain('TempPass2026');
  });

  const moderatorCases: Array<[CreateModeratorDto['role'], 'airline' | 'hotel']> = [
    [UserRole.AirlineModerator, 'airline'],
    [UserRole.HotelModerator, 'hotel'],
  ];

  it.each(moderatorCases)('creates a %s with one provider association and a forced password change', async (role, providerType) => {
    const result = await service.createModerator(input({ role }));

    if (providerType === 'airline') {
      expect(airlines.exists).toHaveBeenCalledWith({ _id: new Types.ObjectId(airlineId) });
      expect(connection.collection).not.toHaveBeenCalled();
    } else {
      expect(connection.collection).toHaveBeenCalledWith('hotels');
      expect(hotels.findOne).toHaveBeenCalledWith(
        { _id: new Types.ObjectId(airlineId) },
        { projection: { _id: 1 } },
      );
    }

    expect(users.create).toHaveBeenCalledWith(expect.objectContaining({
      name: 'Amina Hassan',
      email: 'amina.moderator@example.com',
      role,
      assignedProviderId: new Types.ObjectId(airlineId),
      mustChangePassword: true,
      termsAndPrivacyConsent: false,
      passwordHash: expect.stringMatching(/^scrypt\$/),
    }));
    const passwordHash = createdAccount.passwordHash as string;
    expect(passwordHash).not.toContain('TempPass2026');
    expect(await verifyPassword('TempPass2026', passwordHash)).toBe(true);
    expect(result).toEqual({
      id: moderatorId.toString(),
      name: 'Amina Hassan',
      email: 'amina.moderator@example.com',
      role,
      status: 'Active',
      assignedProviderId: airlineId,
      mustChangePassword: true,
    });
    expect(JSON.stringify(result)).not.toMatch(/TempPass2026|passwordHash|scrypt/i);
  });

  it('rejects a nonexistent airline before creating an account', async () => {
    airlines.exists.mockResolvedValue(null);

    await expect(service.createModerator(input({ role: UserRole.AirlineModerator })))
      .rejects.toMatchObject({
        status: 400,
        response: expect.objectContaining({
          errors: [{ field: 'providerId', messages: ['Selected airline does not exist'] }],
        }),
      });
    expect(users.create).not.toHaveBeenCalled();
  });

  it('rejects a nonexistent hotel before creating an account', async () => {
    hotels.findOne.mockResolvedValue(null);

    await expect(service.createModerator(input({ role: UserRole.HotelModerator })))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(users.create).not.toHaveBeenCalled();
  });

  it('maps a concurrent unique-email collision to a field-level conflict', async () => {
    users.create.mockRejectedValueOnce({ code: 11000 });

    await expect(service.createModerator(input()))
      .rejects.toMatchObject({
        status: 409,
        response: expect.objectContaining({
          errors: [{ field: 'email', messages: ['An account with this email address already exists'] }],
        }),
      });
  });

  it('rejects an invalid provider ID before provider lookup', async () => {
    await expect(service.createModerator(input({ providerId: 'bad-id' })))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(airlines.exists).not.toHaveBeenCalled();
    expect(users.create).not.toHaveBeenCalled();
  });

  it('fails closed if the provider lookup dependency is unavailable', async () => {
    const unavailable = new AdminModeratorsService(
      users as unknown as Model<User>,
      undefined,
      undefined,
    );

    await expect(unavailable.createModerator(input({ role: UserRole.AirlineModerator })))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(users.create).not.toHaveBeenCalled();
  });
});

function input(overrides: Partial<CreateModeratorDto> = {}): CreateModeratorDto {
  return Object.assign(new CreateModeratorDto(), {
    name: ' Amina Hassan ',
    email: 'amina.moderator@example.com',
    role: UserRole.AirlineModerator,
    providerId: '6712f8a64ed426807929a456',
    temporaryPassword: 'TempPass2026',
    ...overrides,
  });
}
