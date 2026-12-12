import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from './page';

const mocks = vi.hoisted(() => ({ replace: vi.fn(), login: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock('../../components/auth/auth-provider', () => ({ useAuth: () => ({ login: mocks.login }) }));

describe('LoginPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState({}, '', '/login');
    mocks.login.mockResolvedValue({ id: 'u1', name: 'Traveler', email: 'traveler@example.com', role: 'Registered User' });
  });

  it('validates required values without sending an API request', async () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(mocks.login).not.toHaveBeenCalled();
  });

  it('sends safe client next destinations only through frontend routing', async () => {
    window.history.replaceState({}, '', '/login?next=%2Faccount%2Fchange-password');
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(mocks.login).toHaveBeenCalledWith({ email: 'traveler@example.com', password: 'secret123' }));
    expect(mocks.replace).toHaveBeenCalledWith('/account/change-password');
  });

  it('uses the registered-user home when there is no safe next destination', async () => {
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/account'));
  });

  it.each(['Administrator', 'Hotel Moderator', 'Airline Moderator'] as const)(
    'uses the staff home for a %s when there is no safe next destination',
    async (role) => {
      mocks.login.mockResolvedValue({ id: 's1', name: 'Staff', email: 'staff@example.com', role });
      render(<LoginPage />);
      fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'staff@example.com' } });
      fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
      fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

      await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/dashboard'));
    },
  );

  it('preserves safe backend returnTo destinations for existing booking flows', async () => {
    window.history.replaceState({}, '', '/login?returnTo=%2Fflight-bookings%2Fnew%3FflightId%3Df1%26cabinId%3Dc1');
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(mocks.login).toHaveBeenCalledWith({
      email: 'traveler@example.com',
      password: 'secret123',
      returnTo: '/flight-bookings/new?flightId=f1&cabinId=c1',
    }));
    expect(mocks.replace).toHaveBeenCalledWith('/flight-bookings/new?flightId=f1&cabinId=c1');
  });

  it('rejects unsafe next destinations and falls back to the role home', async () => {
    window.history.replaceState({}, '', '/login?next=%2F%2Fevil.example');
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/account'));
  });

  it('forces temporary-password accounts to the change-password route', async () => {
    mocks.login.mockResolvedValue({ id: 'u1', name: 'Moderator', email: 'mod@example.com', role: 'Airline Moderator', mustChangePassword: true });
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'mod@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'temporary123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/account/change-password'));
  });

  it('shows an authentication error and does not navigate after failure', async () => {
    mocks.login.mockRejectedValue({ statusCode: 401 });
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText(/email address or password is incorrect/i)).toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('shows the specific suspended-account message returned by the backend', async () => {
    mocks.login.mockRejectedValue({ statusCode: 403, message: 'Account suspended' });
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(/this account has been suspended/i)).toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it('shows a lockout message when the backend rejects further login attempts', async () => {
    mocks.login.mockRejectedValue({ statusCode: 429, message: 'Account is temporarily locked' });
    render(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveler@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(/too many attempts/i)).toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
