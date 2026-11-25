import { describe, expect, it } from 'vitest';
import { isNavigationItemActive, primaryNavigation } from './navigation';

describe('primary navigation', () => {
  it('marks home active only on the home route', () => {
    expect(isNavigationItemActive('/', primaryNavigation[0])).toBe(true);
    expect(isNavigationItemActive('/flights/123', primaryNavigation[0])).toBe(false);
  });

  it('keeps nested booking steps in the booking section', () => {
    const booking = primaryNavigation[1];
    expect(isNavigationItemActive('/flight-bookings/summary', booking)).toBe(true);
    expect(isNavigationItemActive('/flight-bookings/summary/payment', booking)).toBe(true);
  });
});
