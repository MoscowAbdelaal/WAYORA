import { apiClient } from "./client";
import type {
  AccountRow,
  AdminSelectionOptions,
  AuditRow,
  BookingRow,
  BookingAnalytics,
  DashboardUser,
  FlightManifest,
  HotelReservations,
  ModeratorCreated,
  ModeratorInput,
  PageInfo,
  ReportRow,
} from "../../types/dashboard";

export type DashboardFilters = Record<string, string | number | undefined>;
const objectId = /^[a-f\d]{24}$/i;
export function requireResourceId(value: string) {
  if (!objectId.test(value))
    throw new Error("Enter a valid 24-character resource ID.");
  return value;
}
export const getDashboardUser = (signal?: AbortSignal) =>
  apiClient.get<DashboardUser>("/auth/me", undefined, {
    signal,
    cache: "no-store",
  });
export const listAccounts = (params: DashboardFilters, signal?: AbortSignal) =>
  apiClient.get<{ accounts: AccountRow[]; pagination: PageInfo }>(
    "/admin/accounts",
    params,
    { signal, cache: "no-store" },
  );
export const getAdminSelectionOptions = (signal?: AbortSignal) =>
  apiClient.get<AdminSelectionOptions>("/admin/selection-options", undefined, { signal, cache: "no-store" });
export const listAdminBookings = (
  params: DashboardFilters,
  signal?: AbortSignal,
) =>
  apiClient.get<{ bookings: BookingRow[]; pagination: PageInfo }>(
    "/admin/bookings",
    params,
    { signal, cache: "no-store" },
  );
export const getAdminBookingAnalytics = (
  params: { dateFrom: string; dateTo: string },
  signal?: AbortSignal,
) =>
  apiClient.get<BookingAnalytics>("/admin/bookings/analytics", params, {
    signal,
    cache: "no-store",
  });
export const listReports = (params: DashboardFilters, signal?: AbortSignal) =>
  apiClient.get<{ reports: ReportRow[]; pagination: PageInfo }>(
    "/admin/reports",
    params,
    { signal, cache: "no-store" },
  );
export const getReport = (id: string, signal?: AbortSignal) =>
  apiClient.get<ReportRow>(
    `/admin/reports/${requireResourceId(id)}`,
    undefined,
    { signal, cache: "no-store" },
  );
export const getAdminContent = (
  type: string,
  id: string,
  signal?: AbortSignal,
) => {
  if (!["post", "comment", "review", "itinerary"].includes(type))
    throw new Error("Unsupported reported content type.");
  return apiClient.get<{ id: string; type: string; content: Record<string, unknown> }>(
    `/admin/content/${type}/${requireResourceId(id)}`,
    undefined,
    { signal, cache: "no-store" },
  );
};
export const listAuditLogs = (params: DashboardFilters, signal?: AbortSignal) =>
  apiClient.get<{ auditLogs: AuditRow[]; pagination: PageInfo }>(
    "/admin/audit-logs",
    params,
    { signal, cache: "no-store" },
  );
export const changeAccountStatus = (
  id: string,
  action: "suspend" | "reactivate",
) =>
  apiClient.patch<{ id: string; status: string }>(
    `/admin/accounts/${requireResourceId(id)}/${action}`,
  );
export const resetAdminPassword = (id: string, temporaryPassword: string) =>
  apiClient.post<{ message: string }>(
    `/admin/users/${requireResourceId(id)}/reset-password`,
    { temporaryPassword },
  );
export const changeProviderStatus = (
  type: "airline" | "hotel",
  id: string,
  action: "deactivate" | "reactivate",
) =>
  apiClient.patch<{ id: string; status: string }>(
    `/admin/providers/${type}/${requireResourceId(id)}/${action}`,
  );
export const createModerator = (input: ModeratorInput) => {
  requireResourceId(input.providerId);
  return apiClient.post<ModeratorCreated>("/admin/moderators", input);
};
export const resolveReport = (
  id: string,
  action: "dismiss" | "hide" | "delete",
) =>
  apiClient.patch<ReportRow>(`/admin/reports/${requireResourceId(id)}`, {
    action,
  });
export function moderateContent(
  type: "post" | "comment" | "review" | "itinerary",
  id: string,
  action: "hide" | "delete",
) {
  const path = `/admin/content/${type}/${requireResourceId(id)}`;
  return action === "hide"
    ? apiClient.patch(path + "/hide")
    : apiClient.delete(path);
}
export const listFlightBookings = (
  id: string,
  params: DashboardFilters,
  signal?: AbortSignal,
) =>
  apiClient.get<FlightManifest>(
    `/flights/${requireResourceId(id)}/bookings`,
    params,
    { signal, cache: "no-store" },
  );
export const downloadFlightPassengersCsv = (id: string) =>
  apiClient.getBlob(
    `/flights/${requireResourceId(id)}/passengers/export`,
    { headers: { Accept: "text/csv" } },
  );
export const listHotelReservations = (id: string, signal?: AbortSignal) =>
  apiClient.get<HotelReservations>(
    `/hotels/${requireResourceId(id)}/reservations`,
    undefined,
    { signal, cache: "no-store" },
  );
export const cancelHotelReservationByProvider = (id: string) =>
  apiClient.post<{
    bookingId: string;
    status: "Cancelled";
    cancelledAt: string;
    refundPercentage: number;
    refundAmount: { value: number; currency: string };
    refund: {
      id: string;
      amount: { value: number; currency: string };
      status: "Pending" | "Refunded" | "Failed";
    };
  }>(`/hotel-bookings/${requireResourceId(id)}/provider-cancel`);
