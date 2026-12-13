export type ApiFieldErrors = Record<string, string>;

/** Extracts only explicitly field-associated messages from the shared API error contract. */
export function apiFieldErrors(error: unknown): ApiFieldErrors {
  if (!error || typeof error !== 'object') return {};
  const value = error as {
    errors?: unknown;
    /** Accept the legacy shape used by older dashboard validation helpers. */
    error?: unknown;
    field?: unknown;
    message?: unknown;
  };
  const list = Array.isArray(value.errors) ? value.errors : Array.isArray(value.error) ? value.error : [];
  const result: ApiFieldErrors = {};
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as { field?: unknown; messages?: unknown };
    if (typeof entry.field !== 'string' || !Array.isArray(entry.messages)) continue;
    const messages = entry.messages.filter((message): message is string => typeof message === 'string' && message.trim().length > 0);
    if (messages.length) Object.defineProperty(result, entry.field, { value: messages.join(' '), enumerable: true, configurable: true });
  }
  if (!Object.keys(result).length && typeof value.field === 'string') {
    const messages = Array.isArray(value.message) ? value.message.filter((message): message is string => typeof message === 'string') : typeof value.message === 'string' ? [value.message] : [];
    if (messages.length) Object.defineProperty(result, value.field, { value: messages.join(' '), enumerable: true, configurable: true });
  }
  return result;
}
