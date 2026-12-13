import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';
import { getCurrentUser, login, messageFor, register, requestPasswordReset, resetPassword, verifyEmail } from './auth';

vi.mock('./client', () => ({
  apiClient: { post: vi.fn(), get: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

describe('auth API helpers', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends registration data to the backend contract without storing credentials', async () => {
    vi.mocked(apiClient.post).mockResolvedValue({ id: '1', name: 'Amina', email: 'amina@example.com' });
    await register({ name: 'Amina', email: 'amina@example.com', password: 'Travel2026', termsAndPrivacyConsent: true });
    expect(apiClient.post).toHaveBeenCalledWith('/auth/register', expect.objectContaining({ termsAndPrivacyConsent: true }));
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('uses the login endpoint and preserves backend error messages', async () => {
    vi.mocked(apiClient.post).mockResolvedValue({ id: '1', name: 'Amina', email: 'amina@example.com', role: 'Registered User' });
    await login({ email: 'amina@example.com', password: 'Travel2026' });
    expect(apiClient.post).toHaveBeenCalledWith('/auth/login', { email: 'amina@example.com', password: 'Travel2026' });
    expect(messageFor({ message: ['Invalid email or password'] }, 'fallback')).toBe('Invalid email or password');
  });

  it('restores identity from /auth/me without writing browser storage', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ id: '1', name: 'Amina', email: 'amina@example.com', role: 'Registered User' });
    await expect(getCurrentUser()).resolves.toMatchObject({ id: '1', role: 'Registered User' });
    expect(apiClient.get).toHaveBeenCalledWith('/auth/me');
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('sends the verification token to the public verification endpoint without storing it', async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ message: 'Email address verified successfully' });
    await verifyEmail('single-use-verification-token');
    expect(apiClient.get).toHaveBeenCalledWith('/auth/verify-email', { token: 'single-use-verification-token' });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('requests a password reset through the public endpoint', async () => {
    vi.mocked(apiClient.post).mockResolvedValue({ message: 'If an account exists for that email, a password reset link has been sent' });
    await requestPasswordReset('amina@example.com');
    expect(apiClient.post).toHaveBeenCalledWith('/auth/forgot-password', { email: 'amina@example.com' });
  });

  it('submits a password reset token and new password without persisting either', async () => {
    vi.mocked(apiClient.post).mockResolvedValue({ message: 'Password reset successfully. Please log in again.' });
    await resetPassword({ token: 'private-password-reset-token', newPassword: 'Travel2026' });
    expect(apiClient.post).toHaveBeenCalledWith('/auth/reset-password', { token: 'private-password-reset-token', newPassword: 'Travel2026' });
    expect(window.localStorage.length).toBe(0);
    expect(window.sessionStorage.length).toBe(0);
  });
});
