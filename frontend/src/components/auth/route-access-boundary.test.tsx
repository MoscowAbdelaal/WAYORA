import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from './auth-provider';
import { RouteAccessBoundary } from './route-access-boundary';
import LoginPage from '../../app/login/page';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  currentUser: vi.fn(),
  login: vi.fn(),
  logout: vi.fn(),
  pathname: '/login',
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ replace: mocks.replace }),
}));

vi.mock('../../lib/api/auth', () => ({
  getCurrentUser: () => mocks.currentUser(),
  login: (input: unknown) => mocks.login(input),
  logout: () => mocks.logout(),
}));

const registeredUser = {
  id: 'u1',
  name: 'Traveler',
  email: 'traveler@example.com',
  role: 'Registered User',
};

describe('RouteAccessBoundary login redirects', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = '/login';
    window.history.replaceState({}, '', '/login');
    mocks.currentUser.mockResolvedValue(null);
    mocks.login.mockResolvedValue(registeredUser);
  });

  it('does not override the login page destination when login establishes the session', async () => {
    render(
      <AuthProvider>
        <RouteAccessBoundary>
          <LoginPage />
        </RouteAccessBoundary>
      </AuthProvider>,
    );

    fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: registeredUser.email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/account'));
    expect(mocks.replace).not.toHaveBeenCalledWith('/dashboard');
  });

  it('preserves a booking returnTo destination through the authenticated route boundary', async () => {
    const returnTo = '/hotel-bookings/new?hotelId=h1&roomId=r1&checkIn=2026-12-20&checkOut=2026-12-22&guests=1&rooms=1';
    window.history.replaceState({}, '', `/login?returnTo=${encodeURIComponent(returnTo)}`);
    const app = () => (
      <AuthProvider>
        <RouteAccessBoundary>
          <LoginPage />
        </RouteAccessBoundary>
      </AuthProvider>
    );
    const { rerender } = render(app());

    fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: registeredUser.email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(returnTo));
    expect(mocks.login).toHaveBeenCalledWith({ email: registeredUser.email, password: 'secret123', returnTo });

    mocks.pathname = '/hotel-bookings/new';
    rerender(app());
    expect(mocks.replace).not.toHaveBeenCalledWith('/account');
  });

  it('sends a wrong-role next destination to forbidden instead of the role home', async () => {
    window.history.replaceState({}, '', '/login?next=%2Fhotels%2Fmanage');
    mocks.login.mockResolvedValue({ ...registeredUser, role: 'Airline Moderator' });
    const app = () => (
      <AuthProvider>
        <RouteAccessBoundary>
          <LoginPage />
        </RouteAccessBoundary>
      </AuthProvider>
    );
    const { rerender } = render(app());

    fireEvent.change(await screen.findByLabelText('Email address'), { target: { value: registeredUser.email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/hotels/manage'));
    mocks.pathname = '/hotels/manage';
    rerender(app());

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/forbidden'));
    expect(mocks.replace).not.toHaveBeenCalledWith('/dashboard');
  });

  it('still redirects a session that was already authenticated when opening login', async () => {
    mocks.currentUser.mockResolvedValue(registeredUser);
    render(
      <AuthProvider>
        <RouteAccessBoundary>
          <p>Login route content</p>
        </RouteAccessBoundary>
      </AuthProvider>,
    );

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/account'));
  });

  it.each(['Administrator', 'Hotel Moderator', 'Airline Moderator'] as const)(
    'redirects an authenticated %s from registration to its role home',
    async (role) => {
      mocks.pathname = '/register';
      mocks.currentUser.mockResolvedValue({ ...registeredUser, role });
      render(
        <AuthProvider>
          <RouteAccessBoundary>
            <p>Registration form</p>
          </RouteAccessBoundary>
        </AuthProvider>,
      );

      await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/dashboard'));
      expect(screen.queryByText('Registration form')).not.toBeInTheDocument();
    },
  );

  it('sends a forced-password session from registration to the required password update', async () => {
    mocks.pathname = '/register';
    mocks.currentUser.mockResolvedValue({ ...registeredUser, mustChangePassword: true });
    render(
      <AuthProvider>
        <RouteAccessBoundary>
          <p>Registration form</p>
        </RouteAccessBoundary>
      </AuthProvider>,
    );

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/account/change-password'));
    expect(screen.queryByText('Registration form')).not.toBeInTheDocument();
  });

  it('restores a forced-password session on the change-password route after reload', async () => {
    mocks.pathname = '/account/change-password';
    mocks.currentUser.mockResolvedValue({ ...registeredUser, mustChangePassword: true });
    render(
      <AuthProvider>
        <RouteAccessBoundary>
          <p>Change password form</p>
        </RouteAccessBoundary>
      </AuthProvider>,
    );

    expect(await screen.findByText('Change password form')).toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalledWith('/login');
  });

  it('still redirects a restored forced-password session away from other protected routes', async () => {
    mocks.pathname = '/dashboard';
    mocks.currentUser.mockResolvedValue({ ...registeredUser, mustChangePassword: true });
    render(
      <AuthProvider>
        <RouteAccessBoundary>
          <p>Dashboard content</p>
        </RouteAccessBoundary>
      </AuthProvider>,
    );

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/account/change-password'));
    expect(screen.queryByText('Dashboard content')).not.toBeInTheDocument();
  });
});
