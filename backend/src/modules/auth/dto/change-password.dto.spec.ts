import { validate } from 'class-validator';
import { ChangePasswordDto } from './change-password.dto';

describe('ChangePasswordDto', () => {
  it('accepts a current password and a new password with the required format', async () => {
    expect(await validate(dto('Travel2026', 'NewTravel2027'))).toHaveLength(0);
  });

  it.each([
    ['short1', ['minLength']],
    ['allletters', ['matches']],
    ['12345678', ['matches']],
  ])('rejects invalid new password %s with field-level validation errors', async (newPassword, constraints) => {
    const errors = await validate(dto('Travel2026', newPassword));
    expect(errors.map((error) => error.property)).toContain('newPassword');
    expect(Object.keys(errors.find((error) => error.property === 'newPassword')?.constraints ?? {}))
      .toEqual(expect.arrayContaining(constraints));
  });
});

function dto(currentPassword: string, newPassword: string): ChangePasswordDto {
  return Object.assign(new ChangePasswordDto(), { currentPassword, newPassword });
}
