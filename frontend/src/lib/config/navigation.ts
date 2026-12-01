export type NavigationItem = {
  label: string;
  href: string;
  description: string;
};

/** Links to routes that are available in the current frontend build. */
export const primaryNavigation: NavigationItem[] = [
  { label: 'Home', href: '/', description: 'WAYORA overview' },
  {
    label: 'Booking review',
    href: '/flight-bookings/summary',
    description: 'Review saved passenger and baggage details',
  },
  { label: 'My flights', href: '/flight-bookings', description: 'View and manage your flight bookings' },
  {
    label: 'Blog & Community',
    href: '/blog',
    description: 'Browse travel stories, tags, and public author profiles',
  },
  {
    label: 'Explore itineraries',
    href: '/itineraries/explore',
    description: 'Discover and clone public travel plans',
  },
  {
    label: 'My itineraries',
    href: '/itineraries',
    description: 'Plan and manage your own trips',
  },
  { label: 'Flights', href: '/flights/search', description: 'Search one-way and round-trip flights' },
  { label: 'Hotels', href: '/hotels/search', description: 'Search stays by destination and dates' },
  { label: 'My reservations', href: '/hotel-bookings', description: 'Manage your hotel stays' },
  { label: 'My hotel', href: '/hotels/manage', description: 'Manage the hotel assigned to your account' },
];

export function isNavigationItemActive(pathname: string, item: NavigationItem) {
  return item.href === '/' ? pathname === '/' : pathname.startsWith(`${item.href}/`) || pathname === item.href;
}
