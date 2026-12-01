import { describe, expect, it } from 'vitest';
import { isNavigationItemActive, navigationForRole, primaryNavigation } from './navigation';

describe('role-aware navigation', () => {
  it('highlights the correct route and nested route', () => {
    const flights = primaryNavigation.find((item) => item.href === '/flights/search')!;
    expect(isNavigationItemActive('/flights/search', flights)).toBe(true);
    expect(isNavigationItemActive('/flights/search/results', flights)).toBe(true);
    expect(isNavigationItemActive('/hotels/search', flights)).toBe(false);
  });

  it('shows only public links to guests', () => {
    const labels = navigationForRole(null).map((item) => item.label);
    expect(labels).toEqual(['Flights', 'Stays', 'Discover', 'Journal']);
  });

  it('shows traveler and moderator links only for their matching roles', () => {
    expect(navigationForRole('Registered User').map((item) => item.label)).toContain('My itineraries');
    expect(navigationForRole('Airline Moderator').map((item) => item.label)).toContain('Manage flights');
    expect(navigationForRole('Airline Moderator').map((item) => item.label)).not.toContain('Manage hotel');
    expect(navigationForRole('Hotel Moderator').map((item) => item.label)).toContain('Manage hotel');
    expect(navigationForRole('Administrator').map((item) => item.label)).toContain('Staff dashboard');
  });
});
