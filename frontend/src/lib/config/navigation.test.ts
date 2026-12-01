import { describe, expect, it } from 'vitest';
import { isNavigationItemActive, primaryNavigation } from './navigation';

describe('primary navigation', () => {
  it('marks home active only on the home route', () => {
    expect(isNavigationItemActive('/', primaryNavigation[0])).toBe(true);
    expect(isNavigationItemActive('/flights/123', primaryNavigation[0])).toBe(false);
  });

  it('keeps nested booking steps in the booking section', () => {
    const booking = primaryNavigation[1];
    expect(booking.href).toBe('/flight-bookings/summary');
    expect(isNavigationItemActive('/flight-bookings/summary', booking)).toBe(true);
    expect(isNavigationItemActive('/flight-bookings/summary/payment', booking)).toBe(true);
  });

  it('points hotel discovery and the assigned hotel at their own routes', () => {
    expect(primaryNavigation.find((item) => item.label === 'Hotels')?.href).toBe('/hotels/search');
    expect(primaryNavigation.find((item) => item.label === 'My hotel')?.href).toBe('/hotels/manage');
  });

  it('links public itinerary discovery and the owner itinerary list to implemented routes', () => {
    expect(primaryNavigation.find((item) => item.label === 'Explore itineraries')?.href).toBe('/itineraries/explore');
    const mine = primaryNavigation.find((item) => item.label === 'My itineraries');
    expect(mine?.href).toBe('/itineraries');
    expect(isNavigationItemActive('/itineraries/abc', mine!)).toBe(true);
  });
});
