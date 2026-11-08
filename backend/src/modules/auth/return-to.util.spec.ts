import { BadRequestException } from '@nestjs/common';
import { normalizeReturnTo } from './return-to.util';

describe('normalizeReturnTo', () => {
  it.each([
    '/',
    '/flight-bookings/hold?flightId=flight-1',
    '/posts/new',
    '/reviews/hotel-1',
  ])('accepts an allowed application route: %s', (route) => {
    expect(normalizeReturnTo(`  ${route} `)).toBe(route);
  });

  it.each([
    'https://evil.example/phish',
    '//evil.example/phish',
    '/\\evil.example/phish',
    '/api/auth/me',
    '/unknown-private-route',
    '/flights/\u0000bad',
  ])('rejects an unsafe or unsupported destination: %s', (route) => {
    expect(() => normalizeReturnTo(route)).toThrow(BadRequestException);
  });

  it('allows login without a return route', () => {
    expect(normalizeReturnTo(undefined)).toBeUndefined();
  });
});
