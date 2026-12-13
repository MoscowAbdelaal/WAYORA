import { describe, expect, it } from 'vitest';
import { applicationRoles, canRoleAccessPath, decideRouteAccess, getDefaultAuthenticatedPath, isSafeBackendReturnTo, isSafeLoginNext } from './route-access';

describe('central route access policy', () => {
  it('allows every authenticated role to manage its own account', () => {
    applicationRoles.forEach((role) => expect(canRoleAccessPath({ role }, '/account')).toBe(true));
    applicationRoles.forEach((role) => expect(canRoleAccessPath({ role }, '/account/change-password')).toBe(true));
    applicationRoles.forEach((role) => expect(canRoleAccessPath({ role }, '/notifications')).toBe(true));
  });

  it.each([
    ['Registered User', '/flight-bookings', true],
    ['Registered User', '/flight-bookings/summary', true],
    ['Registered User', '/favourites', true],
    ['Administrator', '/favourites', false],
    ['Administrator', '/flight-bookings', false],
    ['Administrator', '/flight-bookings/summary', false],
    ['Airline Moderator', '/flight-bookings', false],
    ['Hotel Moderator', '/flight-bookings', false],
    ['Airline Moderator', '/flights/manage/new', true],
    ['Hotel Moderator', '/flights/manage/new', false],
    ['Hotel Moderator', '/hotels/manage', true],
    ['Airline Moderator', '/hotels/manage', false],
    ['Administrator', '/dashboard/audit', true],
    ['Airline Moderator', '/dashboard/audit', false],
    ['Airline Moderator', '/dashboard/flight-bookings', true],
    ['Hotel Moderator', '/dashboard/hotel-reservations', true],
    ['Registered User', '/itineraries', true],
    ['Hotel Moderator', '/itineraries', false],
    ['Registered User', '/itineraries/explore', true],
    ['Administrator', '/blog/new', false],
  ] as const)('%s access to %s is %s', (role, route, allowed) => {
    expect(canRoleAccessPath({ role }, route)).toBe(allowed);
  });

  it('returns role-specific homes and forces temporary passwords through password change', () => {
    expect(getDefaultAuthenticatedPath({ role: 'Registered User' })).toBe('/account');
    expect(getDefaultAuthenticatedPath({ role: 'Administrator' })).toBe('/dashboard');
    expect(getDefaultAuthenticatedPath({ role: 'Airline Moderator', mustChangePassword: true })).toBe('/account/change-password');
  });

  it('redirects guests from protected routes and members away from authentication pages', () => {
    expect(decideRouteAccess(null, '/account', false)).toBe('login');
    expect(decideRouteAccess(null, '/notifications', false)).toBe('login');
    expect(decideRouteAccess(null, '/flight-bookings', false)).toBe('login');
    expect(decideRouteAccess({ role: 'Registered User' }, '/login', false)).toBe('authenticated-home');
    expect(decideRouteAccess({ role: 'Registered User' }, '/register', false)).toBe('authenticated-home');
    expect(decideRouteAccess(null, '/account', true)).toBe('loading');
  });

  it('keeps hotel search public for guests and registered users', () => {
    expect(decideRouteAccess(null, '/hotels/search', false)).toBe('allow');
    expect(decideRouteAccess({ role: 'Registered User' }, '/hotels/search', false)).toBe('allow');
  });

  it('forces temporary passwords through the password route and enforces checkout verification', () => {
    expect(decideRouteAccess({ role: 'Airline Moderator', mustChangePassword: true }, '/flights/manage', false)).toBe('change-password');
    expect(decideRouteAccess({ role: 'Registered User', emailVerified: false }, '/bookings/flight/abc/payment', false)).toBe('verify-email');
    expect(decideRouteAccess({ role: 'Registered User', emailVerified: false }, '/bookings/flight/abc/policies', false)).toBe('allow');
  });

  it('accepts only relative app routes for client login redirects', () => {
    expect(isSafeLoginNext('/account')).toBe(true);
    expect(isSafeLoginNext('/notifications')).toBe(true);
    expect(isSafeLoginNext('/favourites')).toBe(true);
    expect(isSafeLoginNext('/flights/manage/f1')).toBe(true);
    expect(isSafeLoginNext('//attacker.example')).toBe(false);
    expect(isSafeLoginNext('/\\attacker.example')).toBe(false);
    expect(isSafeLoginNext('https://attacker.example')).toBe(false);
    expect(isSafeLoginNext('/api/auth/me')).toBe(false);
    expect(isSafeLoginNext('/unknown-route')).toBe(false);
  });

  it('keeps only backend-allowlisted booking return destinations', () => {
    expect(isSafeBackendReturnTo('/flight-bookings/new?flightId=f1')).toBe(true);
    expect(isSafeBackendReturnTo('//attacker.example')).toBe(false);
    expect(isSafeBackendReturnTo('/api/auth/me')).toBe(false);
    expect(isSafeBackendReturnTo('https://attacker.example')).toBe(false);
  });
});
