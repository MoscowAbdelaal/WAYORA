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
];

export function isNavigationItemActive(pathname: string, item: NavigationItem) {
  return item.href === '/' ? pathname === '/' : pathname.startsWith(`${item.href}/`) || pathname === item.href;
}
