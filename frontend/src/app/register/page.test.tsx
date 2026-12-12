import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RegisterPage from './page';

const mocks = vi.hoisted(() => ({ replace: vi.fn(), register: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock('../../lib/api/auth', () => ({ register: mocks.register }));

describe('RegisterPage (ACC-01)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.register.mockResolvedValue({ id: 'user-1', name: 'Amina Hassan', email: 'amina@example.com' });
  });

  function completeValidForm() {
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Amina Hassan' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'amina@example.com' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Travel2026' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'Travel2026' } });
    fireEvent.click(screen.getByRole('checkbox'));
  }

  it('submits required registration data and continues to sign in', async () => {
    render(<RegisterPage />);
    completeValidForm();
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(mocks.register).toHaveBeenCalledWith({
      name: 'Amina Hassan',
      email: 'amina@example.com',
      password: 'Travel2026',
      termsAndPrivacyConsent: true,
    }));
    expect(mocks.replace).toHaveBeenCalledWith('/login?notice=registered');
  });

  it('rejects invalid email, weak password, and missing consent inline', async () => {
    render(<RegisterPage />);
    fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Amina Hassan' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'not-an-email' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'letters-only' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'letters-only' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));

    expect(await screen.findByText('Enter a valid email address.')).toBeInTheDocument();
    expect(screen.getByText('Use at least 8 characters, including a letter and a number.')).toBeInTheDocument();
    expect(screen.getByText('Accept the Terms & Conditions and Privacy Policy to continue.')).toBeInTheDocument();
    expect(mocks.register).not.toHaveBeenCalled();
  });

  it('maps backend field validation and duplicate-email errors to clear messages', async () => {
    mocks.register.mockRejectedValueOnce({
      statusCode: 400,
      message: 'Validation failed',
      errors: [{ field: 'name', messages: ['name must not be blank'] }],
    });
    render(<RegisterPage />);
    completeValidForm();
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText('name must not be blank')).toBeInTheDocument();

    mocks.register.mockRejectedValueOnce({ statusCode: 409 });
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByText(/account with this email address already exists/i)).toBeInTheDocument();
  });
});
