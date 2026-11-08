import { ValidationError } from 'class-validator';
import { validationExceptionFactory } from './validation-error.util';

describe('validationExceptionFactory', () => {
  it('returns every field and all messages without internal details', () => {
    const exception = validationExceptionFactory([
      { property: 'email', constraints: { isEmail: 'email must be an email' } },
      { property: 'password', constraints: { minLength: 'password must be longer than or equal to 8 characters', matches: 'password must contain a digit' } },
    ] as ValidationError[]);

    expect(exception.getStatus()).toBe(400);
    expect(exception.getResponse()).toEqual({
      message: ['email must be an email', 'password must be longer than or equal to 8 characters', 'password must contain a digit'],
      errors: [
        { field: 'email', messages: ['email must be an email'] },
        { field: 'password', messages: ['password must be longer than or equal to 8 characters', 'password must contain a digit'] },
      ],
    });
  });

  it('uses dotted paths for nested validation errors', () => {
    const exception = validationExceptionFactory([
      { property: 'profile', children: [{ property: 'phone', constraints: { isPhoneNumber: 'phone is invalid' } }] },
    ] as ValidationError[]);
    expect((exception.getResponse() as { errors: unknown }).errors).toEqual([
      { field: 'profile.phone', messages: ['phone is invalid'] },
    ]);
  });
});
