import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AccountPage from './page';

const mocks = vi.hoisted(() => ({
  getProfile: vi.fn(),
  updateProfile: vi.fn(),
  deactivateAccount: vi.fn(),
  refresh: vi.fn(),
  logout: vi.fn(),
  replace: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock('../../components/auth/auth-provider', () => ({ useAuth: () => ({ refresh: mocks.refresh, logout: mocks.logout }) }));
vi.mock('../../lib/api/auth', () => ({
  deactivateAccount: mocks.deactivateAccount,
  getProfile: mocks.getProfile,
  messageFor: (error: { message?: string }, fallback: string) => error.message ?? fallback,
  updateProfile: mocks.updateProfile,
}));
vi.mock('../../lib/api/reference-data', () => ({
  getReferenceCatalog: vi.fn().mockResolvedValue({ countries: [{ code: 'EG', name: 'Egypt', currency: 'EGP' }, { code: 'US', name: 'United States', currency: 'USD' }], cities: [], attractions: [] }),
}));

const originalProfile = {
  id: 'u1', name: 'Amina Hassan', email: 'amina@example.com', role: 'Registered User',
  phoneNumber: '+201012345678', preferredCurrency: 'EGP',
};

describe('Account profile editing (ACC-09)', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute('open', ''); } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute('open'); } });
  });

  afterEach(() => {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'close');
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.logout.mockResolvedValue(undefined);
    mocks.getProfile.mockResolvedValue(originalProfile);
    mocks.updateProfile.mockResolvedValue({ ...originalProfile, name: 'Amina Mohamed', phoneNumber: '+201055512345', preferredCurrency: 'USD' });
  });

  it('saves the permitted profile fields and displays the saved profile', async () => {
    render(<AccountPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Amina Mohamed' } });
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: '+201055512345' } });
    fireEvent.focus(screen.getByRole('combobox', { name: 'Preferred currency' }));
    fireEvent.click(await screen.findByRole('option', { name: 'USD' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledWith({
      name: 'Amina Mohamed', phoneNumber: '+201055512345', preferredCurrency: 'USD',
    }));
    expect(await screen.findByText('Amina Mohamed')).toBeInTheDocument();
    expect(await screen.findByText('+201055512345')).toBeInTheDocument();
    expect(await screen.findByText('USD')).toBeInTheDocument();
    expect(mocks.refresh).toHaveBeenCalledOnce();
  });

  it('shows backend field validation and keeps the existing profile when an update is rejected', async () => {
    mocks.updateProfile.mockRejectedValue({
      statusCode: 400,
      message: 'Review the fields marked below.',
      errors: [{ field: 'phoneNumber', messages: ['Enter a valid phone number.'] }],
    });
    render(<AccountPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }));
    fireEvent.change(screen.getByLabelText('Phone number'), { target: { value: 'not-a-number' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Enter a valid phone number.')).toBeInTheDocument();
    expect(screen.getByLabelText('Phone number')).toHaveAttribute('aria-invalid', 'true');
    expect(mocks.getProfile).toHaveBeenCalledOnce();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('does not submit a blank name', async () => {
    render(<AccountPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }));
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(await screen.findByText('Enter your name before saving.')).toBeInTheDocument();
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it('requires confirmation, deactivates, clears auth, and returns home', async () => {
    mocks.deactivateAccount.mockResolvedValue({ message: 'Account deactivated.' });
    render(<AccountPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Review deactivation' }));
    expect(screen.getByRole('dialog', { name: 'Deactivate this account?' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate account' }));

    await waitFor(() => expect(mocks.deactivateAccount).toHaveBeenCalledOnce());
    expect(mocks.logout).toHaveBeenCalledOnce();
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/?notice=account-deactivated'));
  });

  it('keeps the user signed in and shows the backend conflict when upcoming bookings block deactivation', async () => {
    mocks.deactivateAccount.mockRejectedValue({ statusCode: 409, message: 'Upcoming confirmed bookings prevent deactivation.' });
    render(<AccountPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Review deactivation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Deactivate account' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Upcoming confirmed bookings prevent deactivation.');
    expect(mocks.logout).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});
