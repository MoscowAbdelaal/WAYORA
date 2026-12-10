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
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/login',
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

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/'));
    expect(mocks.replace).not.toHaveBeenCalledWith('/account');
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
});
