
export type NavItem = {
  label: string;
  href: string;
  external?: boolean;
};

export const primaryNav: NavItem[] = [
  {
    label: 'Home',
    href: '/',
  },
  {
    label: 'Flights',
    href: '/flights',
  },
  {
    label: 'Hotels',
    href: '/hotels',
  },
  {
    label: 'Itineraries',
    href: '/itineraries',
  },
  {
    label: 'Travel Blogs',
    href: '/blogs',
  },
];
