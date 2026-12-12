import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ChangePasswordPage from './page';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  logout: vi.fn(),
  changePassword: vi.fn(),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock('../../../components/auth/auth-provider', () => ({ useAuth: () => ({ logout: mocks.logout }) }));
vi.mock('../../../lib/api/auth', () => ({
  changePassword: mocks.changePassword,
  messageFor: (_error: unknown, fallback: string) => fallback,
}));

describe('ChangePasswordPage (ACC-08)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.changePassword.mockResolvedValue({ message: 'Password changed successfully.' });
    mocks.logout.mockResolvedValue(undefined);
  });

  function fillValidForm() {
    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'CurrentPass1' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'NewTravel2027' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'NewTravel2027' } });
  }

  it('validates required current password, new password rules, and confirmation locally', async () => {
    render(<ChangePasswordPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByText('Enter your current password.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Current password'), { target: { value: 'CurrentPass1' } });
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'weak' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'weak' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/at least 8 characters/i);

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'NewTravel2027' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'DifferentPass2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
    expect(await screen.findByText('The new passwords do not match.')).toBeInTheDocument();
    expect(mocks.changePassword).not.toHaveBeenCalled();
  });

  it('shows an incorrect current-password error without treating it as a session timeout', async () => {
    mocks.changePassword.mockRejectedValue({ statusCode: 401, message: 'Current password is incorrect' });
    render(<ChangePasswordPage />);
    fillValidForm();
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));

    expect(await screen.findByText('Your current password is incorrect.')).toBeInTheDocument();
    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.logout).not.toHaveBeenCalled();
  });

  it('submits current and new passwords, signs out, and redirects after success', async () => {
    render(<ChangePasswordPage />);
    fillValidForm();
    fireEvent.click(screen.getByRole('button', { name: 'Update password' }));

    await waitFor(() => expect(mocks.changePassword).toHaveBeenCalledWith({
      currentPassword: 'CurrentPass1',
      newPassword: 'NewTravel2027',
    }));
    expect(mocks.logout).toHaveBeenCalledOnce();
    expect(mocks.replace).toHaveBeenCalledWith('/login?notice=password-changed');
  });
});
