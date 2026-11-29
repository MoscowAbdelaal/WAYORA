import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../../components/auth/auth-provider';
import { ManageFlightsLink } from './manage-flights-link';
import { ModeratorGate } from './moderator-gate';
import { RequestFailure } from './request-failure';

const replace = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace, push: vi.fn() }), usePathname: () => '/flights/manage/f1' }));
vi.mock('../../../components/auth/auth-provider', () => ({ useAuth: vi.fn() }));
const auth = vi.mocked(useAuth);
const session = (user: unknown, loading = false) => auth.mockReturnValue({ user, loading } as ReturnType<typeof useAuth>);

describe('moderator entry point and route protection', () => {
  beforeEach(() => replace.mockReset());

  it.each(['Registered User', 'Hotel Moderator', 'Administrator'])('hides "Manage flights" from %s', (role) => {
    session({ id: 'u', role });
    render(<ManageFlightsLink />);
    expect(screen.queryByRole('link', { name: 'Manage flights' })).not.toBeInTheDocument();
  });

  it('hides it from guests and while the session is loading', () => {
    session(null);
    const { rerender } = render(<ManageFlightsLink />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    session(null, true);
    rerender(<ManageFlightsLink />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('shows it to airline moderators', () => {
    session({ id: 'u', role: 'Airline Moderator' });
    render(<ManageFlightsLink />);
    expect(screen.getByRole('link', { name: 'Manage flights' })).toHaveAttribute('href', '/flights/manage');
  });

  it('sends a guest to login and back to the moderator page (401)', () => {
    session(null);
    render(<ModeratorGate><p>secret</p></ModeratorGate>);
    expect(replace).toHaveBeenCalledWith('/login?returnTo=%2Fflights%2Fmanage%2Ff1');
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
  });

  it('denies other roles', () => {
    session({ id: 'u', role: 'Registered User' });
    render(<ModeratorGate><p>secret</p></ModeratorGate>);
    expect(screen.getByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
    expect(screen.queryByText('secret')).not.toBeInTheDocument();
  });

  it('asks a moderator with a temporary password to change it first', () => {
    session({ id: 'u', role: 'Airline Moderator', mustChangePassword: true });
    render(<ModeratorGate><p>secret</p></ModeratorGate>);
    expect(screen.getByRole('heading', { name: 'Change your temporary password first' })).toBeInTheDocument();
  });

  it('renders the screen for an airline moderator', () => {
    session({ id: 'u', role: 'Airline Moderator' });
    render(<ModeratorGate><p>secret</p></ModeratorGate>);
    expect(screen.getByText('secret')).toBeInTheDocument();
  });

  it.each([
    [401, 'Your session has ended', 'Sign in again'],
    [403, 'Access denied', 'Search flights instead'],
    [404, 'Flight not found', 'Back to your flights'],
  ])('turns a backend %s into a clear state', (statusCode, title, action) => {
    render(<RequestFailure error={{ statusCode, message: 'Your airline has been deactivated and cannot view flights' }} />);
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: action })).toBeInTheDocument();
    if (statusCode === 401) expect(screen.getByRole('link', { name: action })).toHaveAttribute('href', '/login?returnTo=%2Fflights%2Fmanage%2Ff1');
    if (statusCode === 403) expect(screen.getByText('Your airline has been deactivated and cannot view flights')).toBeInTheDocument();
  });
});
