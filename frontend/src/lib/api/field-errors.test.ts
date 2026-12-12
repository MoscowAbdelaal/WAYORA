import { describe, expect, it } from 'vitest';
import { apiFieldErrors } from './field-errors';

describe('apiFieldErrors', () => {
  it('maps multiple structured field errors from the current API contract', () => {
    expect(apiFieldErrors({ errors: [
      { field: 'email', messages: ['Must be an email', 4] },
      { field: 'profile.phoneNumber', messages: ['Invalid phone number'] },
    ] })).toEqual({ email: 'Must be an email', 'profile.phoneNumber': 'Invalid phone number' });
  });

  it('supports the legacy field/message contract and ignores unassociated messages', () => {
    expect(apiFieldErrors({ field: 'passengers.0.extraBags', message: 'Must be between 0 and 2' }))
      .toEqual({ 'passengers.0.extraBags': 'Must be between 0 and 2' });
    expect(apiFieldErrors({ message: 'Bad request' })).toEqual({});
    expect(apiFieldErrors(null)).toEqual({});
  });
});
