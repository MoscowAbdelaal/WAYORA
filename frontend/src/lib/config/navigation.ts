import type { ApplicationRole } from './route-access';

export type NavigationItem = {
  label: string;
  href: string;
  description: string;
  roles?: readonly ApplicationRole[];
};

/** Only routes available in the current frontend build are included. */
export const primaryNavigation: NavigationItem[] = [
  { label: 'Flights', href: '/flights/search', description: 'Search available flights' },
  { label: 'Stays', href: '/hotels/search', description: 'Find a hotel for your trip' },
  { label: 'Discover', href: '/itineraries/explore', description: 'Explore shared itineraries' },
  { label: 'Journal', href: '/blog', description: 'Read travel stories from the community' },
  { label: 'My itineraries', href: '/itineraries', description: 'Plan and manage your trips', roles: ['Registered User'] },
  { label: 'My flights', href: '/flight-bookings', description: 'View your flight bookings', roles: ['Registered User'] },
  { label: 'My stays', href: '/hotel-bookings', description: 'Manage your hotel stays', roles: ['Registered User'] },
  { label: 'Favourites', href: '/favourites', description: 'View saved hotels and shared itineraries', roles: ['Registered User'] },
  { label: 'Manage flights', href: '/flights/manage', description: 'Manage airline flights', roles: ['Airline Moderator'] },
  { label: 'Manage hotel', href: '/hotels/manage', description: 'Manage your hotel listings', roles: ['Hotel Moderator'] },
  { label: 'Staff dashboard', href: '/dashboard', description: 'Open the staff dashboard', roles: ['Administrator', 'Airline Moderator', 'Hotel Moderator'] },
];

export function isNavigationItemActive(pathname: string, item: NavigationItem) {
  return item.href === '/' ? pathname === '/' : pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function navigationForRole(role?: string | null) {
  return primaryNavigation.filter((item) => !item.roles || (role && item.roles.includes(role as ApplicationRole)));
}
