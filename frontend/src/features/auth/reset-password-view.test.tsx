import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ResetPasswordView } from './reset-password-view';

const { mockResetPassword, mockUseAuth } = vi.hoisted(() => ({ mockResetPassword: vi.fn(), mockUseAuth: vi.fn() }));

vi.mock('../../lib/api/auth', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api/auth')>('../../lib/api/auth');
  return { ...actual, resetPassword: mockResetPassword };
});
vi.mock('../../components/auth/auth-provider', () => ({ useAuth: mockUseAuth }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));

describe('ResetPasswordView', () => {
  const logout = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    logout.mockResolvedValue(undefined);
    mockUseAuth.mockReturnValue({ logout });
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => window.history.replaceState({}, '', '/'));

  it('shows recovery for a missing token without calling the API', () => {
    render(<ResetPasswordView token={null} hasTokenQuery={false} />);
    expect(screen.getByRole('heading', { name: 'Reset link unavailable' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Request another reset link' })).toHaveAttribute('href', '/forgot-password');
    expect(mockResetPassword).not.toHaveBeenCalled();
  });

  it('removes the token from the address bar and resets password successfully', async () => {
    mockResetPassword.mockResolvedValue({ message: 'Password reset successfully. Please log in again.' });
    window.history.pushState({}, '', '/reset-password?token=private-password-reset-token');
    render(<ResetPasswordView token="private-password-reset-token" hasTokenQuery />);
    await waitFor(() => expect(window.location.search).toBe(''));
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Travel2026' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'Travel2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByRole('heading', { name: 'Password updated' })).toBeInTheDocument();
    expect(mockResetPassword).toHaveBeenCalledWith({ token: 'private-password-reset-token', newPassword: 'Travel2026' });
    expect(logout).toHaveBeenCalledOnce();
    expect(screen.queryByText(/private-password-reset-token/)).not.toBeInTheDocument();
  });

  it('shows one recovery message for invalid, expired, or previously used tokens', async () => {
    mockResetPassword.mockRejectedValue({ statusCode: 400, message: 'Invalid or expired password reset link' });
    render(<ResetPasswordView token="private-password-reset-token" hasTokenQuery={false} />);
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Travel2026' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'Travel2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByText(/invalid, expired, or has already been used/)).toBeInTheDocument();
  });

  it('validates password confirmation in the browser without calling the API', async () => {
    render(<ResetPasswordView token="private-password-reset-token" hasTokenQuery={false} />);
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Travel2026' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'Different2026' } });
    fireEvent.click(screen.getByRole('button', { name: 'Set new password' }));
    expect(await screen.findByText('The passwords do not match.')).toBeInTheDocument();
    expect(mockResetPassword).not.toHaveBeenCalled();
  });
});
