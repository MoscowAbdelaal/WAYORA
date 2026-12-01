import type { ApiError } from '../../types/api';

export function apiErrorText(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (!error || typeof error !== 'object') return fallback;
  const api = error as Partial<ApiError>;
  const messages = Array.isArray(api.message) ? api.message : api.message ? [api.message] : [];
  const fieldMessages = (api.errors ?? []).flatMap((item) => item.messages ?? []);
  const lines = [...messages];
  fieldMessages.forEach((message) => {
    if (!lines.includes(message)) lines.push(message);
  });
  if (lines.length > 0) return lines.join(' ');
  if (api.statusCode === 401) return 'Sign in is required.';
  if (api.statusCode === 403) return 'You can only manage the hotel assigned to your account.';
  if (api.statusCode === 404) return 'That hotel or room could not be found.';
  return fallback;
}

export function isApiError(error: unknown): error is ApiError {
  return Boolean(error && typeof error === 'object' && 'statusCode' in error);
}
