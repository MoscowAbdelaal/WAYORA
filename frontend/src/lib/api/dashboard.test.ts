import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as dashboard from "./dashboard";

const id = "6712f8a64ed426807929a123";
const fetchMock = vi.fn();
beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({}),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});
function lastRequest() {
  const [url, options] = fetchMock.mock.calls.at(-1)!;
  return { url: new URL(url), options };
}
describe("Dashboard API contracts", () => {
  it("loads server identity with cookies and no cache", async () => {
    await dashboard.getDashboardUser();
    const { url, options } = lastRequest();
    expect(url.pathname).toBe("/api/auth/me");
    expect(options).toMatchObject({
      credentials: "include",
      cache: "no-store",
      method: "GET",
    });
  });
  it.each([
    [dashboard.listAccounts, "/api/admin/accounts"],
    [dashboard.listAdminBookings, "/api/admin/bookings"],
    [dashboard.listReports, "/api/admin/reports"],
    [dashboard.listAuditLogs, "/api/admin/audit-logs"],
  ] as const)("uses the existing list contract %s", async (load, path) => {
    await load({ page: 2, limit: 10, status: "Open" });
    const { url, options } = lastRequest();
    expect(url.pathname).toBe(path);
    expect(url.searchParams.get("page")).toBe("2");
    expect(options.credentials).toBe("include");
    expect(options.cache).toBe("no-store");
  });
  it("loads provider booking analytics for a selected date range", async () => {
    await dashboard.getAdminBookingAnalytics({ dateFrom: "2026-11-01", dateTo: "2026-11-30" });
    const { url, options } = lastRequest();
    expect(url.pathname).toBe("/api/admin/bookings/analytics");
    expect(url.searchParams.get("dateFrom")).toBe("2026-11-01");
    expect(url.searchParams.get("dateTo")).toBe("2026-11-30");
    expect(options).toMatchObject({ credentials: "include", cache: "no-store", method: "GET" });
  });
  it("sends only the report action to the resolution endpoint", async () => {
    await dashboard.resolveReport(id, "hide");
    const { url, options } = lastRequest();
    expect(url.pathname).toBe(`/api/admin/reports/${id}`);
    expect(options.method).toBe("PATCH");
    expect(JSON.parse(options.body)).toEqual({ action: "hide" });
  });
  it("loads sanitized reported content through the admin-only content endpoint", async () => {
    await dashboard.getAdminContent("post", id);
    const { url, options } = lastRequest();
    expect(url.pathname).toBe(`/api/admin/content/post/${id}`);
    expect(options).toMatchObject({ method: "GET", credentials: "include", cache: "no-store" });
    expect(() => dashboard.getAdminContent("flight", id)).toThrow(/Unsupported/);
  });
  it("keeps account and provider status endpoints distinct", async () => {
    await dashboard.changeAccountStatus(id, "suspend");
    expect(lastRequest().url.pathname).toBe(
      `/api/admin/accounts/${id}/suspend`,
    );
    await dashboard.changeProviderStatus("airline", id, "reactivate");
    expect(lastRequest().url.pathname).toBe(
      `/api/admin/providers/airline/${id}/reactivate`,
    );
  });
  it("sends a temporary password only to the administrator reset endpoint", async () => {
    await dashboard.resetAdminPassword(id, "TempPass2026");
    expect(lastRequest().url.pathname).toBe(`/api/admin/users/${id}/reset-password`);
    expect(lastRequest().options.method).toBe("POST");
    expect(JSON.parse(lastRequest().options.body)).toEqual({ temporaryPassword: "TempPass2026" });
    expect(lastRequest().options.credentials).toBe("include");
  });
  it("uses the direct content moderation contracts without a delete body", async () => {
    await dashboard.moderateContent("review", id, "hide");
    expect(lastRequest().url.pathname).toBe(
      `/api/admin/content/review/${id}/hide`,
    );
    await dashboard.moderateContent("review", id, "delete");
    expect(lastRequest().options).toMatchObject({
      method: "DELETE",
      credentials: "include",
    });
    expect(lastRequest().options.body).toBeUndefined();
  });
  it("passes role/provider creation fields and preserves the exact password", async () => {
    const input = {
      name: "Moderator",
      email: "m@example.com",
      role: "Hotel Moderator" as const,
      providerId: id,
      temporaryPassword: " Temp12345 ",
    };
    await dashboard.createModerator(input);
    expect(lastRequest().url.pathname).toBe("/api/admin/moderators");
    expect(JSON.parse(lastRequest().options.body)).toEqual(input);
  });
  it("never sends a claimed user or airline ID to a moderator read", async () => {
    await dashboard.listFlightBookings(id, {
      page: 1,
      limit: 10,
      status: "Confirmed",
    });
    const { url } = lastRequest();
    expect(url.pathname).toBe(`/api/flights/${id}/bookings`);
    expect([...url.searchParams.keys()]).toEqual(["page", "limit", "status"]);
    await dashboard.listHotelReservations(id);
    expect(lastRequest().url.pathname).toBe(`/api/hotels/${id}/reservations`);
    expect(lastRequest().url.search).toBe("");
  });
  it("posts provider hotel cancellation without client-supplied refund or identity data", async () => {
    await dashboard.cancelHotelReservationByProvider(id);
    expect(lastRequest().url.pathname).toBe(
      `/api/hotel-bookings/${id}/provider-cancel`,
    );
    expect(lastRequest().options).toMatchObject({
      method: "POST",
      credentials: "include",
    });
    expect(lastRequest().options.body).toBeUndefined();
  });
  it.each(["bad", "../admin", "a".repeat(25)])(
    "rejects malformed IDs before requesting the API (%s)",
    async (value) => {
      expect(() => dashboard.changeAccountStatus(value, "suspend")).toThrow(
        /valid 24-character/,
      );
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );
  it("retains permission errors for expected UI states", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        statusCode: 403,
        message: "Provider assignment required",
      }),
    });
    await expect(dashboard.listHotelReservations(id)).rejects.toMatchObject({
      statusCode: 403,
    });
  });
  it("preserves the actual password-change 403 response from the identity endpoint", async () => {
    const response = {
      statusCode: 403,
      timestamp: "2026-11-27T10:00:00.000Z",
      path: "/api/auth/me",
      message: "Change your temporary password before accessing this resource",
      error: "Forbidden",
    };
    fetchMock.mockResolvedValue({ ok: false, status: 403, json: async () => response });
    await expect(dashboard.getDashboardUser()).rejects.toEqual(response);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(lastRequest().url.pathname).toBe("/api/auth/me");
  });
});
