import type { ApiError } from '../../types/api';

/**
 * Field-level backend errors (`errors: [{ field, messages }]`, GEN-02) keyed by field name. Nested fields such as
 * `cabins.0.price` keep their full path. Messages of one field are joined into one sentence list.
 */
export function apiFieldErrors(error: unknown): Record<string, string> {
  const api = error as Partial<ApiError> | null;
  const result: Record<string, string> = {};
  (api?.errors ?? []).forEach((entry) => {
    if (!entry?.field) return;
    const text = (entry.messages ?? []).join(' ');
    result[entry.field] = result[entry.field] ? `${result[entry.field]} ${text}` : text;
  });
  return result;
}

export function apiStatus(error: unknown): number | undefined {
  const code = (error as Partial<ApiError> | null)?.statusCode;
  return typeof code === 'number' ? code : undefined;
}

/** The backend's own message(s) as one readable line. */
export function apiMessage(error: unknown): string | undefined {
  const message = (error as Partial<ApiError> | null)?.message;
  if (Array.isArray(message)) return message.filter((line) => typeof line === 'string').join(' ') || undefined;
  return typeof message === 'string' && message ? message : undefined;
}

/**
 * A readable explanation of a failed flight request. The backend message is preferred because it names the exact
 * rule; the fallbacks cover responses without one (GEN-16: understandable errors with a recovery hint).
 */
export function flightErrorText(error: unknown, fallback = 'The flight service could not complete the request. Try again.'): string {
  const status = apiStatus(error);
  const message = apiMessage(error);
  if (status === 0) return 'The flight service could not be reached. Check your connection and try again.';
  if (status === 401) return 'Your session has ended. Sign in again to continue.';
  if (status === 403) return message ?? 'Access denied. Your account cannot perform this action.';
  if (status === 404) return message ?? 'The flight was not found or is not available to your account.';
  if (status === 409) return `${message ?? 'The flight changed since it was loaded.'} Refresh to see its current state.`;
  if (status === 503) return message ?? 'The flight service is temporarily unavailable. Try again later.';
  return message ?? fallback;
}
