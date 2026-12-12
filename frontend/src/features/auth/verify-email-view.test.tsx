import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { VerifyEmailView } from './verify-email-view';

const { mockVerifyEmail, mockUseAuth } = vi.hoisted(() => ({
  mockVerifyEmail: vi.fn(),
  mockUseAuth: vi.fn(),
}));

vi.mock('../../lib/api/auth', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api/auth')>('../../lib/api/auth');
  return { ...actual, verifyEmail: mockVerifyEmail };
});

vi.mock('../../components/auth/auth-provider', () => ({ useAuth: mockUseAuth }));

describe('VerifyEmailView', () => {
  let refresh: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    refresh = vi.fn().mockResolvedValue(null);
    mockUseAuth.mockReturnValue({ user: null, loading: false, refresh });
  });

  afterEach(() => {
    window.history.replaceState({}, '', '/');
  });

  it('shows a missing-token recovery state without calling the backend', () => {
    render(<VerifyEmailView token={null} />);
    expect(screen.getByRole('heading', { name: 'Verification link is incomplete' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to sign in' })).toHaveAttribute('href', '/login');
    expect(mockVerifyEmail).not.toHaveBeenCalled();
  });

  it('verifies a signed-out link and offers sign in', async () => {
    mockVerifyEmail.mockResolvedValue({ message: 'Email address verified successfully' });
    window.history.pushState({}, '', '/verify-email?token=private-verification-token');
    render(<VerifyEmailView token="private-verification-token" />);

    expect(await screen.findByRole('heading', { name: 'Email verified' })).toBeInTheDocument();
    expect(mockVerifyEmail).toHaveBeenCalledWith('private-verification-token');
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(window.location.search).toBe('');
  });

  it('refreshes an existing authenticated session after verification', async () => {
    const user = { id: 'u1', name: 'Amina', email: 'amina@example.com', role: 'Registered User' };
    refresh.mockResolvedValue({ ...user, emailVerified: true });
    mockUseAuth.mockReturnValue({ user, loading: false, refresh });
    mockVerifyEmail.mockResolvedValue({ message: 'Email address verified successfully' });

    render(<VerifyEmailView token="private-verification-token" />);

    expect(await screen.findByText(/Your signed-in session has been refreshed/)).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: 'Continue to WAYORA' })).toHaveAttribute('href', '/');
  });

  it('uses one safe message for invalid, expired, or previously used links', async () => {
    mockVerifyEmail.mockRejectedValue({ statusCode: 400, message: 'Invalid or expired verification link' });
    render(<VerifyEmailView token="private-verification-token" />);

    expect(await screen.findByRole('heading', { name: 'This link can’t be used' })).toBeInTheDocument();
    expect(screen.getByText(/invalid, expired, or has already been used/)).toBeInTheDocument();
    expect(screen.queryByText(/private-verification-token/)).not.toBeInTheDocument();
  });

  it('shows temporary service failures and retries without exposing the token', async () => {
    mockVerifyEmail
      .mockRejectedValueOnce({ statusCode: 503, message: 'private-verification-token internal failure' })
      .mockResolvedValueOnce({ message: 'Email address verified successfully' });
    render(<VerifyEmailView token="private-verification-token" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(mockVerifyEmail).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('heading', { name: 'Email verified' })).toBeInTheDocument();
    expect(screen.queryByText(/private-verification-token/)).not.toBeInTheDocument();
  });
});
