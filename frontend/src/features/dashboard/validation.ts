export type FieldErrors = Record<string, string>;

/** Read only the backend's field/message allowlist, never arbitrary response values. */
export function backendFieldErrors(error: unknown): FieldErrors {
  if (!error || typeof error !== "object") return {};
  const entries = (error as { error?: unknown }).error;
  if (!Array.isArray(entries)) return {};
  const fields: FieldErrors = {};
  for (const entry of entries) {
    if (
      !entry ||
      typeof entry !== "object" ||
      typeof entry.field !== "string" ||
      !Array.isArray(entry.messages)
    )
      continue;
    const messages = entry.messages.filter(
      (message: unknown): message is string => typeof message === "string",
    );
    if (messages.length)
      Object.defineProperty(fields, entry.field, {
        value: messages.join(" "),
        enumerable: true,
        configurable: true,
      });
  }
  return fields;
}

/** The backend contract defines inclusive instants, not an implicit calendar timezone. */
export function bookingInstantFilters(values: Record<string, string>) {
  for (const field of ["dateFrom", "dateTo"]) {
    const value = values[field];
    if (
      value &&
      (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(
        value,
      ) ||
        !Number.isFinite(Date.parse(value)))
    ) {
      throw {
        message: "Use an ISO8601 date and time with Z or an explicit offset.",
        error: [
          {
            field,
            messages: [
              "Include a date, time and timezone, for example 2026-12-01T23:59:59.999Z.",
            ],
          },
        ],
      };
    }
  }
  if (
    values.dateFrom &&
    values.dateTo &&
    Date.parse(values.dateFrom) > Date.parse(values.dateTo)
  ) {
    throw {
      message:
        "The start instant must be on or before the inclusive end instant.",
      error: [
        {
          field: "dateTo",
          messages: ["Must be on or after the start instant."],
        },
      ],
    };
  }
  return values;
}
