import type { ApiError } from '../../types/api';
import type { AuthUser } from '../../types/blog';
import { apiClient } from './client';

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
