import { describe, expect, it } from "vitest";
import { backendFieldErrors, bookingInstantFilters } from "./validation";

describe("Explicit booking instant boundaries", () => {
  it.each([
    [
      "2026-12-01T23:59:59.999Z",
      "2026-12-01T23:59:59.999Z",
      "2026-12-01T12:00:00Z",
      "2026-12-02T00:00:00Z",
    ],
    [
      "2026-12-01T23:59:59.999+02:00",
      "2026-12-01T21:59:59.999Z",
      "2026-12-01T12:00:00+02:00",
      "2026-12-02T00:00:00+02:00",
    ],
    [
      "2026-12-01T23:59:59.999-05:00",
      "2026-12-02T04:59:59.999Z",
      "2026-12-01T12:00:00-05:00",
      "2026-12-02T00:00:00-05:00",
    ],
  ])(
    "preserves the selected final-day inclusive instant %s without timezone conversion",
    (dateTo, utcEnd, finalDayNoon, nextDayStart) => {
      const values = { dateTo };
      expect(bookingInstantFilters(values)).toEqual(values);
      const transmittedEnd = Date.parse(bookingInstantFilters(values).dateTo);
      expect(new Date(transmittedEnd).toISOString()).toBe(utcEnd);
      expect(Date.parse(finalDayNoon)).toBeLessThanOrEqual(transmittedEnd);
      expect(Date.parse(nextDayStart)).toBeGreaterThan(transmittedEnd);
    },
  );
  it.each(["2026-12-01", "2026-12-01T23:59:59", "not-a-date"])(
    "rejects ambiguous or invalid upper bound %s rather than inventing a timezone",
    (dateTo) => {
      expect(() => bookingInstantFilters({ dateTo })).toThrow();
    },
  );
  it("compares actual instants across offsets and rejects reversed ranges", () => {
    expect(() =>
      bookingInstantFilters({
        dateFrom: "2026-12-02T01:00:00+02:00",
        dateTo: "2026-12-01T23:30:00Z",
      }),
    ).not.toThrow();
    expect(() =>
      bookingInstantFilters({
        dateFrom: "2026-12-02T01:00:00Z",
        dateTo: "2026-12-01T23:59:59.999Z",
      }),
    ).toThrow();
  });
  it("allows omitted bounds", () =>
    expect(bookingInstantFilters({})).toEqual({}));
});
describe("Backend field errors", () => {
  it("accepts only string field messages", () =>
    expect(
      backendFieldErrors({
        error: [
          { field: "email", messages: ["Invalid", 3, "Use another email"] },
          { field: 7, messages: ["Ignore"] },
        ],
      }),
    ).toEqual({ email: "Invalid Use another email" }));
  it("ignores plain server labels", () =>
    expect(backendFieldErrors({ error: "Bad Request" })).toEqual({}));
});
