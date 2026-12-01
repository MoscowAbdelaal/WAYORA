import { BadRequestException } from '@nestjs/common';

/**
 * Application routes that may be resumed after login. These are browser routes,
 * never API endpoints; keeping the list here prevents a login request from becoming
 * an open redirect when more frontend modules are added.
 */
const ALLOWED_ROUTE_PREFIXES = [
  '/',
  '/flights',
  '/hotels',
  '/bookings',
  '/flight-bookings',
  '/hotel-bookings',
  '/reviews',
  '/posts',
  '/itineraries',
  '/login',
  '/register',
];

export function normalizeReturnTo(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const destination = value.trim();
  if (!destination || !isAllowedReturnTo(destination)) {
    throw new BadRequestException({
      message: ['returnTo must be an allowed application route'],
      errors: [{ field: 'returnTo', messages: ['returnTo must be an allowed application route'] }],
    });
  }
  return destination;
}

function isAllowedReturnTo(destination: string): boolean {
  if (!destination.startsWith('/') || destination.startsWith('//') || destination.startsWith('/\\')) return false;
  if (/^[\\/\s]*https?:/i.test(destination) || containsControlCharacter(destination)) return false;

  const pathname = destination.split(/[?#]/, 1)[0];
  if (pathname === '/api' || pathname.startsWith('/api/')) return false;
  return ALLOWED_ROUTE_PREFIXES.some((prefix) =>
    prefix === '/' ? pathname === '/' : pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

function containsControlCharacter(value: string): boolean {
  return [...value].some((character) => {
    const code = character.charCodeAt(0);
    return code < 0x20 || code === 0x7f;
  });
}
