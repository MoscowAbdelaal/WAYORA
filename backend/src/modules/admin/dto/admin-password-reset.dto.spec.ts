import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AdminPasswordResetDto } from './admin-password-reset.dto';

describe('AdminPasswordResetDto', () => {
  it('accepts a compliant temporary password', async () => {
    const dto = plainToInstance(AdminPasswordResetDto, { temporaryPassword: 'TempPass2026' });
    expect(await validate(dto)).toHaveLength(0);
  });

  it.each(['short1', '12345678', 'LettersOnly'])('rejects a noncompliant password', async (password) => {
    const dto = plainToInstance(AdminPasswordResetDto, { temporaryPassword: password });
    const errors = await validate(dto);
    expect(errors.map(({ property }) => property)).toContain('temporaryPassword');
  });
});
