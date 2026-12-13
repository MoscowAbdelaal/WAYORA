import { apiClient } from './client';
import type { ApiError } from '../../types/api';

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  mustChangePassword?: boolean;
  emailVerified?: boolean;
  /** Airline or hotel id of a moderator's assignment, as returned by GET /auth/me. */
  assignedProviderId?: string | null;
};

export type Profile = AuthUser & {
  phoneNumber: string | null;
  preferredCurrency: string | null;
};

export type RegisterInput = {
  name: string;
  email: string;
  password: string;
  termsAndPrivacyConsent: true;
};

export type LoginInput = { email: string; password: string; returnTo?: string };

export async function register(input: RegisterInput) {
  return apiClient.post<{ id: string; name: string; email: string }>('/auth/register', input);
}

export function verifyEmail(token: string) {
  return apiClient.get<{ message: string }>('/auth/verify-email', { token });
}

export function requestPasswordReset(email: string) {
  return apiClient.post<{ message: string }>('/auth/forgot-password', { email });
}

export function resetPassword(input: { token: string; newPassword: string }) {
  return apiClient.post<{ message: string }>('/auth/reset-password', input);
}

export function login(input: LoginInput) {
  return apiClient.post<AuthUser>('/auth/login', input);
}

export function logout() {
  return apiClient.post<{ message: string }>('/auth/logout');
}

/**
 * Returns the authenticated user from the HTTP-only session cookie,
 * or null when the viewer is an unauthenticated guest.
 */
export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    return await apiClient.get<AuthUser>('/auth/me');
  } catch (error) {
    const status = (error as ApiError)?.statusCode;
    if (status === 401 || status === 403 || status === 0) {
      return null;
    }
    return null;
  }
}

export function getProfile() {
  return apiClient.get<Profile>('/users/me');
}

export function updateProfile(input: { name?: string; phoneNumber?: string; preferredCurrency?: string }) {
  return apiClient.patch<Profile>('/users/me', input);
}

export function changePassword(input: { currentPassword: string; newPassword: string }) {
  return apiClient.patch<{ message: string }>('/auth/change-password', input);
}

export function deactivateAccount() {
  return apiClient.delete<{ message: string }>('/users/me', {
    body: JSON.stringify({ confirmDeactivation: true }),
  });
}

export function messageFor(error: unknown, fallback: string) {
  const message = (error as Partial<ApiError> | null)?.message;
  return Array.isArray(message) ? message.join(' ') : message || fallback;
}
