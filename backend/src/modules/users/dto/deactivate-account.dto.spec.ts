import { validate } from 'class-validator';
import { DeactivateAccountDto } from './deactivate-account.dto';

describe('DeactivateAccountDto', () => {
  it('accepts an explicit true confirmation', async () => {
    expect(await validate(Object.assign(new DeactivateAccountDto(), {
      confirmDeactivation: true,
    }))).toHaveLength(0);
  });

  it.each([undefined, false, 'true'])('rejects missing or invalid confirmation %s', async (value) => {
    const dto = Object.assign(new DeactivateAccountDto(), { confirmDeactivation: value });
    const errors = await validate(dto);
    expect(errors.map((error) => error.property)).toContain('confirmDeactivation');
  });
});
