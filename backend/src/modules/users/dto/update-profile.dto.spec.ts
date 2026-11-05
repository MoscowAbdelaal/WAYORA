import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { UpdateProfileDto } from './update-profile.dto';

describe('UpdateProfileDto', () => {
  it('accepts and normalizes profile fields without embedding a currency allowlist', async () => {
    const dto = plainToInstance(UpdateProfileDto, {
      name: ' Amina Hassan ',
      phoneNumber: ' +201012345678 ',
      preferredCurrency: ' egp ',
    });

    expect(dto).toMatchObject({
      name: 'Amina Hassan',
      phoneNumber: '+201012345678',
      preferredCurrency: 'EGP',
    });
    expect(await validate(dto)).toHaveLength(0);
  });

  it('normalizes a well-formed currency code without imposing a static supported-code list', async () => {
    const dto = plainToInstance(UpdateProfileDto, { preferredCurrency: ' jpy ' });
    expect(dto.preferredCurrency).toBe('JPY');
    expect(await validate(dto)).toHaveLength(0);
  });

  it.each([
    [{ name: '   ' }, 'name'],
    [{ phoneNumber: 'not-a-phone' }, 'phoneNumber'],
    [{ preferredCurrency: 'JP1' }, 'preferredCurrency'],
    [{ preferredCurrency: null }, 'preferredCurrency'],
  ])('rejects invalid values for %s', async (fields, field) => {
    const dto = plainToInstance(UpdateProfileDto, fields);
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain(field);
  });
});
