import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ForgotPasswordPage from './page';

const mockRequestPasswordReset = vi.hoisted(() => vi.fn());
vi.mock('../../lib/api/auth', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api/auth')>('../../lib/api/auth');
  return { ...actual, requestPasswordReset: mockRequestPasswordReset };
});

describe('ForgotPasswordPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('shows the same generic confirmation after a request', async () => {
    mockRequestPasswordReset.mockResolvedValue({ message: 'If an account exists for that email, a password reset link has been sent' });
    render(<ForgotPasswordPage />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'traveller@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Email me a reset link' }));
    expect(await screen.findByRole('heading', { name: 'Check your inbox' })).toBeInTheDocument();
    expect(screen.getByText(/same whether or not an account exists/)).toBeInTheDocument();
    expect(mockRequestPasswordReset).toHaveBeenCalledWith('traveller@example.com');
  });

  it('rejects a malformed email in the UI without calling the backend', async () => {
    render(<ForgotPasswordPage />);
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'not-an-email' } });
    fireEvent.click(screen.getByRole('button', { name: 'Email me a reset link' }));
    expect(await screen.findByRole('heading', { name: 'Request not completed' })).toBeInTheDocument();
    expect(screen.getAllByText('Enter a valid email address.')).toHaveLength(1);
    expect(screen.getByLabelText('Email address')).toHaveAttribute('aria-invalid', 'true');
    expect(mockRequestPasswordReset).not.toHaveBeenCalled();
  });
});
