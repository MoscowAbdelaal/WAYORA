import type { AuthUser } from '../api/auth';

export const applicationRoles = ['Registered User', 'Administrator', 'Hotel Moderator', 'Airline Moderator'] as const;
export type ApplicationRole = (typeof applicationRoles)[number];

type RouteRule = {
  id: string;
  test: (pathname: string) => boolean;
  roles: readonly ApplicationRole[];
};

const registered = ['Registered User'] as const;
const staff = ['Administrator', 'Hotel Moderator', 'Airline Moderator'] as const;

export const protectedRouteRules: readonly RouteRule[] = [
  { id: 'notifications', test: (path) => path === '/notifications', roles: applicationRoles },
  { id: 'account', test: (path) => path === '/account' || path.startsWith('/account/'), roles: applicationRoles },
  { id: 'flight-bookings', test: (path) => /^\/flight-bookings(?:\/|$)/.test(path), roles: registered },
  { id: 'hotel-bookings', test: (path) => /^\/hotel-bookings(?:\/|$)/.test(path), roles: registered },
  { id: 'favourites', test: (path) => path === '/favourites', roles: registered },
  { id: 'booking-checkout', test: (path) => /^\/bookings\/[^/]+\/[^/]+\/(?:payment|policies)$/.test(path), roles: registered },
  { id: 'flight-management', test: (path) => /^\/flights\/manage(?:\/|$)/.test(path), roles: ['Airline Moderator'] },
  { id: 'hotel-management', test: (path) => path === '/hotels/manage', roles: ['Hotel Moderator'] },
  { id: 'dashboard', test: (path) => /^\/dashboard(?:\/|$)/.test(path), roles: staff },
  { id: 'private-itineraries', test: (path) => /^\/itineraries(?:\/|$)/.test(path) && !/^\/itineraries\/explore(?:\/|$)/.test(path), roles: registered },
  { id: 'my-posts', test: (path) => path === '/blog/mine' || path === '/blog/new' || /^\/blog\/[^/]+\/edit$/.test(path), roles: registered },
];

export const dashboardAccessSections: Record<ApplicationRole, readonly string[]> = {
  'Registered User': [],
  Administrator: ['overview', 'accounts', 'providers', 'moderators', 'bookings', 'reports', 'moderation', 'audit'],
  'Airline Moderator': ['overview', 'flight-bookings'],
  'Hotel Moderator': ['overview', 'hotel-reservations'],
};

export function ruleForRoute(pathname: string) {
  return protectedRouteRules.find((rule) => rule.test(pathname));
}

export function canRoleAccessPath(user: Pick<AuthUser, 'role'>, pathname: string) {
  const rule = ruleForRoute(pathname);
  if (!rule) return true;
  if (!rule.roles.includes(user.role as ApplicationRole)) return false;
  if (rule.id === 'dashboard') {
    const segments = pathname.replace(/^\/dashboard\/?/, '').split('/').filter(Boolean);
    if (segments.length > 1) return false;
    const section = segments[0] || 'overview';
    return dashboardAccessSections[user.role as ApplicationRole]?.includes(section) ?? false;
  }
  return true;
}

export function routeRequiresVerifiedEmail(pathname: string) {
  return pathname.startsWith('/bookings/') && pathname.includes('/payment');
}

export type RouteDecision = 'loading' | 'allow' | 'login' | 'authenticated-home' | 'change-password' | 'forbidden' | 'verify-email';

export function decideRouteAccess(user: (Pick<AuthUser, 'role'> & Partial<Pick<AuthUser, 'mustChangePassword' | 'emailVerified'>>) | null, pathname: string, loading: boolean): RouteDecision {
  if (loading && (ruleForRoute(pathname) || pathname === '/login' || pathname === '/register')) return 'loading';
  if ((pathname === '/login' || pathname === '/register') && user) return 'authenticated-home';
  if (ruleForRoute(pathname) && !user) return 'login';
  if (user?.mustChangePassword && pathname !== '/account/change-password') return 'change-password';
  if (user && ruleForRoute(pathname) && !canRoleAccessPath(user, pathname)) return 'forbidden';
  if (user && routeRequiresVerifiedEmail(pathname) && user.emailVerified === false) return 'verify-email';
  return 'allow';
}

export function isSafeLoginNext(value: string | null | undefined) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\') || /[\u0000-\u001f\u007f]/.test(value)) return false;
  const path = value.split(/[?#]/, 1)[0];
  if (/^[^/]*:/.test(path) || path === '/api' || path.startsWith('/api/')) return false;
  if (/%2f|%5c/i.test(path)) return false;
  const concreteRoutes = [
    /^\/$/, /^\/login$/, /^\/register$/, /^\/account(?:\/change-password)?$/, /^\/notifications$/, /^\/favourites$/,
    /^\/flights\/(?:search|trip|manage(?:\/new|\/policies|\/[^/]+)?)$/,
    /^\/flights\/[^/]+$/,
    /^\/hotels\/(?:search|manage)$/,
    /^\/hotels\/[^/]+$/,
    /^\/flight-bookings(?:\/summary|\/new|\/[^/]+)?$/,
    /^\/hotel-bookings(?:\/new|\/[^/]+)?$/,
    /^\/bookings\/[^/]+\/[^/]+\/(?:payment|policies)$/,
    /^\/dashboard(?:\/(?:overview|accounts|providers|moderators|bookings|reports|moderation|audit|flight-bookings|hotel-reservations))?$/,
    /^\/itineraries(?:\/new|\/explore(?:\/[^/]+)?|\/[^/]+)?$/,
    /^\/blog(?:\/mine|\/new|\/tags\/[^/]+|\/[^/]+(?:\/edit)?)?$/,
    /^\/authors\/[^/]+$/,
  ];
  return concreteRoutes.some((route) => route.test(path));
}

export function isSafeBackendReturnTo(value: string | null | undefined) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\') || /[\u0000-\u001f\u007f]/.test(value)) return false;
  const pathname = value.split(/[?#]/, 1)[0];
  if (pathname === '/api' || pathname.startsWith('/api/') || /^[^/]*:/.test(pathname)) return false;
  return ['/', '/flights', '/hotels', '/bookings', '/flight-bookings', '/hotel-bookings', '/reviews', '/posts', '/itineraries', '/login', '/register'].some((prefix) => prefix === '/' ? pathname === '/' : pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function getDefaultAuthenticatedPath(user: Pick<AuthUser, 'role' | 'mustChangePassword'>) {
  if (user.mustChangePassword) return '/account/change-password';
  return user.role === 'Registered User' ? '/account' : '/dashboard';
}
