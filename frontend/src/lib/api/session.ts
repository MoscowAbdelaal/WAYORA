import type { ApiError } from '../../types/api';
import { apiClient } from './client';

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: string;
  mustChangePassword: boolean;
  emailVerified?: boolean;
  /** Present only when the account document stores a provider assignment. */
  assignedProviderId?: string | null;
}

/** The signed-in account from GET /api/auth/me. A missing session is null, not an error. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  try {
    return await apiClient.get<CurrentUser>('/auth/me', undefined, { cache: 'no-store' });
  } catch (error) {
    if ((error as ApiError).statusCode === 401) return null;
    throw error;
  }
}
