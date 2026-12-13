import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SiteHeader } from './site-header';

const mocks = vi.hoisted(() => ({ pathname: '/flights/search', user: null as null | { id: string }, logout: vi.fn(), push: vi.fn() }));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('../auth/auth-provider', () => ({
  useAuth: () => ({ user: mocks.user, loading: false, logout: mocks.logout }),
}));
vi.mock('../theme/theme-toggle', () => ({ ThemeToggle: () => <button type="button">Theme</button> }));

describe('SiteHeader responsive navigation', () => {
  beforeEach(() => {
    mocks.pathname = '/flights/search';
    mocks.user = null;
    vi.clearAllMocks();
  });

  it('keeps the menu open after toggling and closes it when the route changes', async () => {
    const { rerender } = render(<SiteHeader />);
    const toggle = screen.getByRole('button', { name: 'Open navigation menu' });
    const menu = document.getElementById('mobile-navigation')!;

    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(menu).not.toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(menu).toBeVisible();

    mocks.pathname = '/blog';
    rerender(<SiteHeader />);
    await waitFor(() => expect(toggle).toHaveAttribute('aria-expanded', 'false'));
    expect(menu).not.toBeVisible();
  });

  it('shows the mobile panel below 1440px and the desktop navigation at 1440px', () => {
    render(<SiteHeader />);
    expect(screen.getByRole('navigation', { name: 'Primary navigation' })).toHaveClass('min-[1440px]:flex');
    expect(document.getElementById('mobile-navigation')).toHaveClass('min-[1440px]:hidden');
  });

  it('revokes the logged-in session before navigating home', async () => {
    mocks.user = { id: 'traveler-1' };
    mocks.logout.mockResolvedValue(undefined);
    render(<SiteHeader />);
    fireEvent.click(screen.getByRole('button', { name: 'Log out' }));

    await waitFor(() => expect(mocks.logout).toHaveBeenCalledOnce());
    expect(mocks.push).toHaveBeenCalledWith('/');
  });
});
