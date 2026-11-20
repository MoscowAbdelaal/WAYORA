import {
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { validate } from 'class-validator';
import { Model } from 'mongoose';
import { AuthService } from './auth.service';
import { RegisterDto } from './dto/register.dto';
import { User } from './schemas/user.schema';
import { createHash } from 'node:crypto';

describe('AuthService registration', () => {
  let service: AuthService;
  let users: { exists: jest.Mock; create: jest.Mock };

  beforeEach(() => {
    users = { exists: jest.fn().mockResolvedValue(null), create: jest.fn() };
    service = new AuthService(users as unknown as Model<User>);
  });

  it('creates an account with a salted hash and returns only safe fields', async () => {
    users.create.mockImplementation(async (record) => ({
      ...record,
      id: 'user-1',
      get: () => new Date('2026-10-31T00:00:00.000Z'),
    }));

    const result = await service.register({
      name: ' Amina Hassan ',
      email: ' AMINA@example.com ',
      password: 'Travel2026',
      termsAndPrivacyConsent: true,
    });

    const stored = users.create.mock.calls[0][0];
    expect(stored.name).toBe('Amina Hassan');
    expect(stored.email).toBe('amina@example.com');
    expect(stored.passwordHash).toMatch(/^scrypt\$[a-f0-9]{32}\$[a-f0-9]{128}$/);
    expect(stored.passwordHash).not.toContain('Travel2026');
    expect(result).toEqual({
      id: 'user-1',
      name: 'Amina Hassan',
      email: 'amina@example.com',
      emailVerified: false,
      termsAndPrivacyConsent: true,
      createdAt: new Date('2026-10-31T00:00:00.000Z'),
    });
    expect(JSON.stringify(result)).not.toContain('password');
  });

  it('rejects an email already present and does not insert an account', async () => {
    users.exists.mockResolvedValue({ _id: 'existing' });
    await expect(service.register(validInput())).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(users.create).not.toHaveBeenCalled();
  });

  it('rejects a duplicate caught by the database unique index', async () => {
    users.create.mockRejectedValue({ code: 11000 });
    await expect(service.register(validInput())).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('returns service unavailable when no database connection is configured', async () => {
    await expect(new AuthService().register(validInput())).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('does not fail registration when verification email delivery fails', async () => {
  const emailService = {
    sendVerificationEmail: jest.fn().mockResolvedValue(false),
  };

  users.create.mockResolvedValue({
    _id: 'user-1',
    id: 'user-1',
    name: 'Amina Hassan',
    email: 'amina@example.com',
    termsAndPrivacyConsent: true,
    get: () => new Date('2026-10-31T00:00:00.000Z'),
  });

  const updateOne = jest.fn().mockResolvedValue({ modifiedCount: 1 });

  const serviceWithEmail = new AuthService(
    {
      ...users,
      updateOne,
    } as unknown as Model<User>,
    emailService as never,
  );

  const result = await serviceWithEmail.register(validInput());

  expect(result.emailVerified).toBe(false);
  expect(result.email).toBe('amina@example.com');
});

  it('sends a verification email after successful registration', async () => {
    const emailService = {
      sendVerificationEmail: jest.fn().mockResolvedValue(true),
    };

    const createdUser = {
      _id: 'user-1',
      id: 'user-1',
      name: 'Amina Hassan',
      email: 'amina@example.com',
      termsAndPrivacyConsent: true,
      get: () => new Date('2026-10-31T00:00:00.000Z'),
    };

    users.create.mockResolvedValue(createdUser);

    const updateOne = jest.fn().mockResolvedValue({ modifiedCount: 1 });

    const serviceWithEmail = new AuthService(
      {
        ...users,
        updateOne,
      } as unknown as Model<User>,
      emailService as never,
    );

    await serviceWithEmail.register(validInput());

    expect(emailService.sendVerificationEmail).toHaveBeenCalledTimes(1);

    const token = emailService.sendVerificationEmail.mock.calls[0][2];

    expect(token).toMatch(/^[a-f\d]{64}$/);

    expect(updateOne).toHaveBeenCalledWith(
      { _id: 'user-1' },
      {
        $set: expect.objectContaining({
          emailVerified: false,
          emailVerificationTokenHash: createHash('sha256')
            .update(token)
            .digest('hex'),
          emailVerificationExpiresAt: expect.any(Date),
        }),
      },
    );
  });
  it.each([
    ['name', { name: '' }],
    ['name', { name: '   ' }],
    ['email', { email: 'not-an-email' }],
    ['password', { password: 'short1' }],
    ['password', { password: 'allletters' }],
    ['password', { password: '12345678' }],
    ['termsAndPrivacyConsent', { termsAndPrivacyConsent: false }],
    ['termsAndPrivacyConsent', { termsAndPrivacyConsent: undefined }],
  ])('rejects invalid %s input', async (field, overrides) => {
    const dto = Object.assign(new RegisterDto(), validInput(), overrides);
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain(field);
  });
});

function validInput(): RegisterDto {
  return Object.assign(new RegisterDto(), {
    name: 'Amina Hassan',
    email: 'amina@example.com',
    password: 'Travel2026',
    termsAndPrivacyConsent: true,
  });
}
