import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UserRole } from '../../auth/schemas/user.schema';
import { CreateModeratorDto } from './create-moderator.dto';

describe('CreateModeratorDto', () => {
  const valid = {
    name: 'Amina Hassan',
    email: 'AMINA@example.com',
    role: UserRole.AirlineModerator,
    providerId: '6712f8a64ed426807929a456',
    temporaryPassword: 'TempPass2026',
  };

  it('accepts valid moderator details and normalizes the email', async () => {
    const dto = plainToInstance(CreateModeratorDto, valid);

    expect(await validate(dto)).toHaveLength(0);
    expect(dto.email).toBe('amina@example.com');
  });

  it.each([
    ['blank name', { name: '   ' }],
    ['invalid email', { email: 'not-an-email' }],
    ['unsupported role', { role: UserRole.Administrator }],
    ['malformed provider ID', { providerId: 'invalid' }],
    ['short temporary password', { temporaryPassword: 'Pass1' }],
    ['password without a digit', { temporaryPassword: 'PasswordOnly' }],
    ['password without a letter', { temporaryPassword: '12345678' }],
    ['both provider fields', { airlineId: valid.providerId, hotelId: valid.providerId }],
  ])('rejects %s', async (_label, overrides) => {
    const dto = plainToInstance(CreateModeratorDto, { ...valid, ...overrides });
    const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });

    expect(errors.length).toBeGreaterThan(0);
  });

  it('rejects missing required fields', async () => {
    const errors = await validate(plainToInstance(CreateModeratorDto, {}));

    expect(errors.map(({ property }) => property)).toEqual(expect.arrayContaining([
      'name', 'email', 'role', 'providerId', 'temporaryPassword',
    ]));
  });
});
