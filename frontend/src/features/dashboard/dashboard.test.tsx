import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../lib/api/dashboard";
import * as flightManagement from "../../lib/api/flight-management";
import { Dashboard } from "./dashboard";
import type {
  DashboardUser,
  ReportRow,
  FlightManifest,
  HotelReservations,
} from "../../types/dashboard";

vi.mock("../../lib/api/dashboard", async (original) => ({
  ...(await original<typeof import("../../lib/api/dashboard")>()),
  getDashboardUser: vi.fn(),
  listAccounts: vi.fn(),
  listAdminBookings: vi.fn(),
  getAdminBookingAnalytics: vi.fn(),
  listReports: vi.fn(),
  getReport: vi.fn(),
  getAdminContent: vi.fn(),
  listAuditLogs: vi.fn(),
  changeAccountStatus: vi.fn(),
  changeProviderStatus: vi.fn(),
  resetAdminPassword: vi.fn(),
  createModerator: vi.fn(),
  resolveReport: vi.fn(),
  moderateContent: vi.fn(),
  cancelHotelReservationByProvider: vi.fn(),
  listFlightBookings: vi.fn(),
  downloadFlightPassengersCsv: vi.fn(),
  listHotelReservations: vi.fn(),
  getAdminSelectionOptions: vi.fn(),
}));
vi.mock("../../lib/api/flight-management", () => ({ listMyFlights: vi.fn() }));
const owner = "6712f8a64ed426807929a123",
  target = "6712f8a64ed426807929a456",
  reportId = "6712f8a64ed426807929a999";
const admin: DashboardUser = {
  id: owner,
  name: "Admin test",
  role: "Administrator",
  mustChangePassword: false,
  assignedProviderId: target,
};
const pagination = { page: 1, limit: 10, total: 0, totalPages: 0 };
// Exact HttpExceptionFilter response from a protected operation restricted during forced password change.
const passwordChangeResponse = {
  statusCode: 403,
  timestamp: "2026-11-27T10:00:00.000Z",
  path: "/api/users/me",
  message: "Change your temporary password before accessing this resource",
  error: "Forbidden",
};
function expectNoPrivilegedRequests() {
  for (const operation of [
    api.listAccounts, api.listAdminBookings, api.listReports, api.getReport, api.getAdminContent,
    api.listAuditLogs, api.listFlightBookings, api.listHotelReservations,
    api.cancelHotelReservationByProvider,
    api.changeAccountStatus, api.changeProviderStatus, api.resetAdminPassword, api.createModerator,
    api.resolveReport, api.moderateContent,
  ]) expect(operation).not.toHaveBeenCalled();
}
const report: ReportRow = {
  id: reportId,
  reporterId: owner,
  contentType: "post",
  contentId: target,
  reason: "Reported test content",
  status: "Open",
  createdAt: "2026-11-27T10:00:00Z",
  updatedAt: "2026-11-27T10:00:00Z",
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.getDashboardUser).mockResolvedValue(admin);
  vi.mocked(api.listAccounts).mockResolvedValue({ accounts: [], pagination });
  vi.mocked(api.listAdminBookings).mockResolvedValue({
    bookings: [],
    pagination,
  });
  vi.mocked(api.getAdminBookingAnalytics).mockResolvedValue({
    period: { dateFrom: "2026-11-01", dateTo: "2026-11-30" },
    providers: [],
  });
  vi.mocked(api.listReports).mockResolvedValue({
    reports: [report],
    pagination: { ...pagination, total: 1, totalPages: 1 },
  });
  vi.mocked(api.getReport).mockResolvedValue(report);
  vi.mocked(api.getAdminContent).mockResolvedValue({ id: target, type: "post", content: { title: "Reported post title", body: "Reported post body", isHidden: true } });
  vi.mocked(api.listAuditLogs).mockResolvedValue({ auditLogs: [], pagination });
  vi.mocked(api.getAdminSelectionOptions).mockResolvedValue({
    accounts: [{ id: target, name: "Traveler target", email: "traveler.target@example.com", role: "Registered User", status: "Active" }],
    airlines: [{ id: target, name: "Target Airline", code: "TA", status: "Active" }],
    hotels: [{ id: target, name: "Target Hotel", cityId: "cairo", cityName: "Cairo", countryCode: "EG", status: "Active" }],
  });
  vi.mocked(api.cancelHotelReservationByProvider).mockResolvedValue({
    bookingId: target,
    status: "Cancelled",
    cancelledAt: "2026-12-12T12:00:00Z",
    refundPercentage: 100,
    refundAmount: { value: 12000, currency: "EGP" },
    refund: { id: reportId, amount: { value: 12000, currency: "EGP" }, status: "Pending" },
  });
  vi.mocked(api.downloadFlightPassengersCsv).mockResolvedValue(new Blob(["Booking reference\r\n"]));
  vi.mocked(api.resetAdminPassword).mockResolvedValue({ message: "Temporary password set. The account holder must change it after logging in." });
  vi.mocked(flightManagement.listMyFlights).mockResolvedValue({
    items: [{ id: target, flightNumber: "TA100", airlineId: owner, departureAirport: "CAI", arrivalAirport: "LHR", schedule: { departure: { utc: "2027-01-01T10:00:00.000Z", local: "2027-01-01T12:00+02:00", timeZone: "Africa/Cairo" }, arrival: { utc: "2027-01-01T14:00:00.000Z", local: "2027-01-01T14:00+00:00", timeZone: "Europe/London" }, durationMinutes: 240 }, status: "Scheduled", cancelledAt: null, cabins: [] }],
    total: 1, page: 1, limit: 10, totalPages: 1,
  });
});
async function open(section: string) {
  render(<Dashboard section={section} />);
  await screen.findByRole("navigation", { name: "Dashboard navigation" });
  if (section === "accounts" || section === "providers" || section === "moderators") {
    try {
      const label = section === "accounts" ? "Account" : section === "providers" ? "Airline" : "Assigned airline";
      const picker = await screen.findByRole("combobox", { name: label });
      fireEvent.focus(picker);
      await screen.findByRole("option", { name: section === "accounts" ? /Traveler target/ : /Target Airline/ });
    } catch { /* A backend permission failure intentionally renders no selector. */ }
  }
}
function fill(label: string, value: string) {
  const selectorLabels: Record<string, [string, string]> = {
    "Verified account ID": ["Account", "Traveler target"],
    "Account to reset": ["Account to reset", "Traveler target"],
    "Verified provider ID": ["Hotel", "Target Hotel"],
    "Assigned provider ID": ["Assigned hotel", "Target Hotel"],
    "Assigned-airline flight ID": ["Assigned flight", "TA100"],
    "Content ID": ["Open reported content", "Reported test content"],
  };
  const selector = selectorLabels[label];
  if (selector) {
    const input = screen.getByRole("combobox", { name: selector[0] });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: selector[1] } });
    fireEvent.click(screen.getByRole("option", { name: new RegExp(selector[1]) }));
    return;
  }
  if (label === "Assigned hotel ID") return;
  const field = screen.getByLabelText(label);
  if (field.getAttribute("role") === "combobox") {
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value } });
    fireEvent.click(screen.getByRole("option", { name: new RegExp(value, "i") }));
    return;
  }
  fireEvent.change(field, { target: { value } });
}
function review(index = 0) {
  fireEvent.click(screen.getAllByRole("button", { name: "Review action" })[index]);
}
function confirm() {
  fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
}

describe("Server-session dashboard boundaries", () => {
  it.each(["Registered User", "Guest", "Unknown"])(
    "does not request privileged data or show controls for %s",
    async (role) => {
      vi.mocked(api.getDashboardUser).mockResolvedValue({ ...admin, role });
      render(<Dashboard section="accounts" />);
      await screen.findByText("Dashboard access unavailable");
      expect(api.listAccounts).not.toHaveBeenCalled();
      expect(
        screen.queryByRole("navigation", { name: "Dashboard navigation" }),
      ).not.toBeInTheDocument();
    },
  );
  it.each(["Airline Moderator", "Hotel Moderator"])(
    "blocks direct admin routes for %s",
    async (role) => {
      vi.mocked(api.getDashboardUser).mockResolvedValue({ ...admin, role });
      render(<Dashboard section="reports" />);
      await screen.findByText("Dashboard access unavailable");
      expect(api.listReports).not.toHaveBeenCalled();
    },
  );
  it.each([
    ["Airline Moderator", "Flight bookings & passengers", "Hotel reservations"],
    ["Hotel Moderator", "Hotel reservations", "Flight bookings & passengers"],
  ])("shows only %s navigation", async (role, permitted, denied) => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({ ...admin, role });
    await open("overview");
    const nav = screen.getByRole("navigation", {
      name: "Dashboard navigation",
    });
    expect(
      within(nav).getByRole("link", { name: permitted }),
    ).toBeInTheDocument();
    expect(within(nav).queryByText(denied)).not.toBeInTheDocument();
    expect(within(nav).queryByText("Accounts")).not.toBeInTheDocument();
    expect(api.listAccounts).not.toHaveBeenCalled();
  });
  it("shows hotel management to hotel moderators instead of a coming-soon notice", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({
      ...admin,
      role: "Hotel Moderator",
    });
    await open("overview");

    expect(
      screen.getByRole("link", { name: "Manage your hotel" }),
    ).toHaveAttribute("href", "/hotels/manage");
    expect(
      screen.queryByText("Management screens coming soon"),
    ).not.toBeInTheDocument();
  });
  it("does not show a false management coming-soon notice to administrators", async () => {
    await open("overview");

    expect(
      screen.queryByText("Management screens coming soon"),
    ).not.toBeInTheDocument();
  });
  it("shows no staff content before the real session response resolves", async () => {
    let resolve!: (user: DashboardUser) => void;
    vi.mocked(api.getDashboardUser).mockReturnValue(
      new Promise((done) => {
        resolve = done;
      }),
    );
    render(<Dashboard section="accounts" />);
    expect(
      screen.getByText("Checking your dashboard access…"),
    ).toBeInTheDocument();
    expect(api.listAccounts).not.toHaveBeenCalled();
    resolve(admin);
    await screen.findByRole("navigation", { name: "Dashboard navigation" });
  });
  it("handles an expired session without privileged API calls", async () => {
    vi.mocked(api.getDashboardUser).mockRejectedValue({ statusCode: 401 });
    render(<Dashboard section="accounts" />);
    await screen.findByText(/Your session has ended/);
    expect(api.listAccounts).not.toHaveBeenCalled();
  });
  it("defensively rejects a profile flagged for password change", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({
      ...admin,
      mustChangePassword: true,
    });
    render(<Dashboard section="accounts" />);
    await screen.findByText("Password change required");
    expect(api.listAccounts).not.toHaveBeenCalled();
  });
  it.each([
    "overview", "accounts", "providers", "moderators", "bookings",
    "reports", "moderation", "audit", "flight-bookings", "hotel-reservations",
  ])("denies dashboard data when the restored identity requires password change on %s", async (section) => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({ ...admin, mustChangePassword: true });
    render(<Dashboard section={section} />);
    await screen.findByText("Password change required");
    expect(screen.getByText(/then sign in again and check access/)).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Dashboard navigation" })).not.toBeInTheDocument();
    expectNoPrivilegedRequests();
  });
  it("keeps ordinary 403 responses in the permission-denied state", async () => {
    vi.mocked(api.getDashboardUser).mockRejectedValue({
      ...passwordChangeResponse,
      message: "You do not have permission to access this resource",
    });
    render(<Dashboard section="accounts" />);
    await screen.findByText("Sign-in or permission required");
    expect(screen.getByText(/Access denied/)).toBeInTheDocument();
    expect(screen.queryByText("Password change required")).not.toBeInTheDocument();
    expectNoPrivilegedRequests();
  });
  it("clears password-change guidance when a retry receives an ordinary denial", async () => {
    vi.mocked(api.getDashboardUser).mockRejectedValueOnce(passwordChangeResponse)
      .mockRejectedValueOnce({ statusCode: 403, message: "Provider assignment required" });
    render(<Dashboard section="accounts" />);
    await screen.findByText("Password change required");
    fireEvent.click(screen.getByRole("button", { name: "Check access again" }));
    await screen.findByText("Sign-in or permission required");
    expect(screen.queryByText("Password change required")).not.toBeInTheDocument();
    expectNoPrivilegedRequests();
  });
  it("loads staff data only after a retry receives a permitted server identity", async () => {
    vi.mocked(api.getDashboardUser).mockRejectedValueOnce(passwordChangeResponse)
      .mockResolvedValueOnce(admin);
    render(<Dashboard section="accounts" />);
    await screen.findByText("Password change required");
    expectNoPrivilegedRequests();
    fireEvent.click(screen.getByRole("button", { name: "Check access again" }));
    await screen.findByRole("navigation", { name: "Dashboard navigation" });
    await waitFor(() => expect(api.listAccounts).toHaveBeenCalledTimes(1));
    expect(screen.queryByText("Password change required")).not.toBeInTheDocument();
  });
  it("fails closed for unknown nested routes", async () => {
    render(<Dashboard section="accounts/other" />);
    await screen.findByText("Dashboard access unavailable");
    expect(api.listAccounts).not.toHaveBeenCalled();
  });
});

describe("Administrative operations and confirmation", () => {
  it("resets a selected account password in the dashboard without exposing it in the confirmation or result", async () => {
    await open("accounts");
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Account" }), { key: "Escape" });
    fill("Account to reset", "Traveler target");
    fill("Temporary password", "TempPass2026");
    review(1);

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveTextContent("Traveler target");
    expect(dialog).not.toHaveTextContent("TempPass2026");
    confirm();

    expect(await screen.findByText(/must change it after logging in/i)).toBeInTheDocument();
    expect(api.resetAdminPassword).toHaveBeenCalledExactlyOnceWith(target, "TempPass2026");
    expect(screen.getByLabelText("Temporary password")).toHaveValue("");
  });
  it("shows admin provider analytics and applies a selected period", async () => {
    vi.mocked(api.getAdminBookingAnalytics).mockResolvedValue({
      period: { dateFrom: "2026-11-01", dateTo: "2026-11-30" },
      providers: [{ bookingType: "flight", providerId: target, providerName: "WAYORA Air", bookingCount: 3, revenue: { value: 12500, currency: "EGP" } }],
    });
    await open("bookings");
    expect(await screen.findByRole("heading", { name: "Bookings and revenue by provider" })).toBeInTheDocument();
    expect(await screen.findByRole("row", { name: /WAYORA Air flight 3/ })).toHaveTextContent(/125/);
    fireEvent.change(screen.getByLabelText("From date (UTC)"), { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getByLabelText("To date (UTC)"), { target: { value: "2026-10-31" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply period" }));
    await waitFor(() => expect(api.getAdminBookingAnalytics).toHaveBeenLastCalledWith({ dateFrom: "2026-10-01", dateTo: "2026-10-31" }, expect.any(AbortSignal)));
  });
  it("associates analytics API validation with the selected date field", async () => {
    vi.mocked(api.getAdminBookingAnalytics)
      .mockResolvedValueOnce({ period: { dateFrom: "2026-11-01", dateTo: "2026-11-30" }, providers: [] })
      .mockRejectedValueOnce({
        statusCode: 400,
        message: "Validation failed",
        errors: [{ field: "dateTo", messages: ["Must be on or after the start date."] }],
      });
    await open("bookings");
    fireEvent.change(screen.getByLabelText("From date (UTC)"), { target: { value: "2026-10-01" } });
    fireEvent.change(screen.getByLabelText("To date (UTC)"), { target: { value: "2026-10-31" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply period" }));

    expect(await screen.findByText("Must be on or after the start date.")).toBeInTheDocument();
    expect(screen.getByLabelText("To date (UTC)")).toHaveAttribute("aria-invalid", "true");
  });
  it("shows authoritative booking details and uses the shared minor-unit formatter", async () => {
    vi.mocked(api.listAdminBookings).mockResolvedValue({
      bookings: [
        {
          bookingType: "flight",
          bookingReference: "BOOK1",
          user: { id: owner, name: "Traveler" },
          provider: { id: target, name: "Airline" },
          dates: { startDate: "2026-12-01", endDate: "2026-12-02" },
          amount: { value: 12345, currency: "USD" },
          status: "Confirmed",
        },
      ],
      pagination: { ...pagination, total: 1, totalPages: 1 },
    });
    await open("bookings");
    await screen.findByText(/123\.45/);
    expect(screen.getByText("BOOK1 (flight)")).toBeInTheDocument();
    expect(screen.getByText(`Traveler (${owner})`)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Review action" }),
    ).not.toBeInTheDocument();
  });
  it("revalidates the server identity when returning to the browser tab", async () => {
    await open("accounts");
    vi.mocked(api.getDashboardUser).mockResolvedValue({
      ...admin,
      role: "Registered User",
    });
    fireEvent(window, new Event("focus"));
    await screen.findByText("Dashboard access unavailable");
    expect(screen.queryByText("Change account status")).not.toBeInTheDocument();
  });
  it("lists account details with API-supported filters and pagination", async () => {
    vi.mocked(api.listAccounts).mockResolvedValue({
      accounts: [
        {
          name: "Traveler",
          email: "traveler@example.com",
          role: "Registered User",
          status: "Active",
          registrationDate: "2026-11-20",
        },
      ],
      pagination: { ...pagination, total: 11, totalPages: 2 },
    });
    await open("accounts");
    await screen.findByText(/traveler@example.com/);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(api.listAccounts).toHaveBeenLastCalledWith(
        { page: 2, limit: 10 },
        expect.any(AbortSignal),
      ),
    );
    fill("Name or email", "Traveler");
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() =>
      expect(api.listAccounts).toHaveBeenLastCalledWith(
        { search: "Traveler", page: 1, limit: 10 },
        expect.any(AbortSignal),
      ),
    );
    expect(
      screen.getByText(/Account deletion is not supported/),
    ).toBeInTheDocument();
  });
  it("never mutates an account before explicit confirmation, and cancellation preserves data", async () => {
    await open("accounts");
    fill("Verified account ID", target);
    review();
    expect(screen.getByRole("alertdialog")).toHaveTextContent(target);
    expect(api.changeAccountStatus).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(api.changeAccountStatus).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });
  it("confirms suspension against a freshly verified identity and shows the outcome", async () => {
    vi.mocked(api.changeAccountStatus).mockResolvedValue({
      id: target,
      status: "Suspended",
    });
    await open("accounts");
    fill("Verified account ID", target);
    review();
    confirm();
    await screen.findByText(`Account ${target}: Suspended.`);
    expect(api.getDashboardUser).toHaveBeenCalledTimes(2);
    expect(api.changeAccountStatus).toHaveBeenCalledExactlyOnceWith(
      target,
      "suspend",
    );
  });
  it("offers only the transition supported by the selected account status", async () => {
    vi.mocked(api.getAdminSelectionOptions).mockResolvedValue({
      accounts: [{ id: target, name: "Traveler target", email: "traveler.target@example.com", role: "Registered User", status: "Suspended" }],
      airlines: [],
      hotels: [],
    });
    await open("accounts");
    fill("Verified account ID", target);
    const action = screen.getByRole("combobox", { name: "Account action" });
    fireEvent.focus(action);
    expect(await screen.findByRole("option", { name: "reactivate" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "suspend" })).not.toBeInTheDocument();
  });
  it("refreshes account status choices after a status conflict", async () => {
    vi.mocked(api.getAdminSelectionOptions)
      .mockResolvedValueOnce({
        accounts: [{ id: target, name: "Traveler target", email: "traveler.target@example.com", role: "Registered User", status: "Active" }],
        airlines: [],
        hotels: [],
      })
      .mockResolvedValueOnce({
        accounts: [{ id: target, name: "Traveler target", email: "traveler.target@example.com", role: "Registered User", status: "Suspended" }],
        airlines: [],
        hotels: [],
      });
    vi.mocked(api.changeAccountStatus).mockRejectedValue({ statusCode: 409 });
    await open("accounts");
    fill("Verified account ID", target);
    review();
    confirm();
    await screen.findByText(/status changed before the action completed/);
    expect(api.getAdminSelectionOptions).toHaveBeenCalledTimes(2);
    const action = screen.getByRole("combobox", { name: "Account action" });
    fireEvent.focus(action);
    expect(await screen.findByRole("option", { name: "reactivate" })).toBeInTheDocument();
  });
  it("stops an action when the cookie account changes after review", async () => {
    await open("accounts");
    fill("Verified account ID", target);
    review();
    vi.mocked(api.getDashboardUser).mockResolvedValue({ ...admin, id: target });
    confirm();
    await screen.findByText("Dashboard access unavailable");
    expect(api.changeAccountStatus).not.toHaveBeenCalled();
  });
  it("blocks a confirmed write when fresh identity verification requires a password change", async () => {
    await open("accounts");
    fill("Verified account ID", target);
    review();
    vi.mocked(api.getDashboardUser).mockRejectedValueOnce(passwordChangeResponse);
    confirm();
    await screen.findByText("Password change required");
    expect(api.changeAccountStatus).not.toHaveBeenCalled();
    expect(screen.queryByText("Change account status")).not.toBeInTheDocument();
  });
  it("clears the provider view when a read returns the password-change guard response", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({ ...admin, role: "Airline Moderator" });
    vi.mocked(api.listFlightBookings).mockRejectedValue({ ...passwordChangeResponse, path: `/api/flights/${target}/bookings` });
    await open("flight-bookings");
    fill("Assigned-airline flight ID", target);
    fireEvent.click(screen.getByRole("button", { name: "Load flight bookings" }));
    await screen.findByText("Password change required");
    expect(api.listFlightBookings).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Load flight bookings" })).not.toBeInTheDocument();
    expect(api.listAdminBookings).not.toHaveBeenCalled();
  });
  it("associates the required provider-flight selection message with its combobox", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({ ...admin, role: "Airline Moderator" });
    await open("flight-bookings");
    fireEvent.click(screen.getByRole("button", { name: "Load flight bookings" }));

    expect(await screen.findByText("Choose one of your assigned flights.")).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Assigned flight" })).toHaveAttribute("aria-invalid", "true");
    expect(api.listFlightBookings).not.toHaveBeenCalled();
  });
  it("clears privileged screens after a backend permission denial", async () => {
    vi.mocked(api.listAccounts).mockRejectedValue({ statusCode: 403 });
    await open("accounts");
    await screen.findByText("Dashboard access unavailable");
    expect(screen.queryByText("Change account status")).not.toBeInTheDocument();
  });
  it("keeps provider actions separate from accounts and confirms their impact", async () => {
    vi.mocked(api.changeProviderStatus).mockResolvedValue({
      id: target,
      status: "Deactivated",
    });
    await open("providers");
    fill("Provider type", "hotel");
    fill("Verified provider ID", target);
    review();
    expect(screen.getByRole("alertdialog")).toHaveTextContent(
      "separate from account suspension",
    );
    confirm();
    await screen.findByText(`hotel ${target}: Deactivated.`);
    expect(api.changeProviderStatus).toHaveBeenCalledExactlyOnceWith(
      "hotel",
      target,
      "deactivate",
    );
    expect(api.changeAccountStatus).not.toHaveBeenCalled();
  });
  it("creates an assigned moderator without displaying or retaining the temporary password", async () => {
    vi.mocked(api.createModerator).mockResolvedValue({
      id: target,
      name: "Moderator",
      role: "Hotel Moderator",
      assignedProviderId: owner,
      mustChangePassword: true,
    });
    await open("moderators");
    fill("Moderator name", "Moderator");
    fill("Moderator email", "mod@example.com");
    fill("Moderator role", "Hotel Moderator");
    fill("Assigned provider ID", owner);
    fill("Temporary password", " SafePass123 ");
    review();
    expect(screen.getByRole("alertdialog")).not.toHaveTextContent(
      "SafePass123",
    );
    confirm();
    await screen.findByText(/Moderator created as Hotel Moderator/);
    expect(api.createModerator).toHaveBeenCalledWith({
      name: "Moderator",
      email: "mod@example.com",
      role: "Hotel Moderator",
      providerId: target,
      temporaryPassword: " SafePass123 ",
    });
    expect(screen.getByLabelText("Temporary password")).toHaveValue("");
  });
  it.each(["hide", "delete"])(
    "confirms report %s through report resolution and refreshes open targets",
    async (action) => {
      const status = action === "hide" ? "Hidden" : "Deleted";
      vi.mocked(api.listReports)
        .mockResolvedValueOnce({ reports: [report], pagination: { ...pagination, total: 1, totalPages: 1 } })
        .mockResolvedValueOnce({ reports: [], pagination });
      vi.mocked(api.resolveReport).mockResolvedValue({
        ...report,
        status,
        resolutionAction: action,
      });
      await open("moderation");
      fill("Content ID", target);
      fill("Moderation action", action);
      review();
      expect(screen.getByRole("alertdialog")).toHaveTextContent(
        action === "delete" ? "irreversible" : "public access",
      );
      expect(api.resolveReport).not.toHaveBeenCalled();
      confirm();
      await screen.findByText(`Report ${reportId}: ${status}.`);
      expect(api.resolveReport).toHaveBeenCalledExactlyOnceWith(reportId, action);
      expect(api.moderateContent).not.toHaveBeenCalled();
      await screen.findByText("There are no open reported items to moderate.");
      expect(api.listReports).toHaveBeenCalledTimes(2);
    },
  );
  it.each(["dismiss", "hide", "delete"])(
    "reviews and confirms report %s, then refreshes the queue with a visible result",
    async (action) => {
      vi.mocked(api.resolveReport).mockResolvedValue({
        ...report,
        status: "Resolved",
      });
      await open("reports");
      await screen.findByText("Reported test content");
      fireEvent.click(
        screen.getByRole("button", { name: `View report ${reportId.slice(-6)}` }),
      );
      await screen.findByRole("heading", { name: "Report details" });
      expect(api.getReport).toHaveBeenCalledWith(
        reportId,
        expect.any(AbortSignal),
      );
      expect(api.getAdminContent).toHaveBeenCalledWith("post", target, expect.any(AbortSignal));
      expect(await screen.findByText("Reported post body")).toBeInTheDocument();
      fill("Report resolution", action);
      review();
      expect(api.resolveReport).not.toHaveBeenCalled();
      confirm();
      await screen.findByText(`Report ${reportId}: Resolved.`);
      expect(api.resolveReport).toHaveBeenCalledExactlyOnceWith(reportId, action);
      await waitFor(() => expect(api.listReports).toHaveBeenCalledTimes(2));
    },
  );
  it("renders only allowlisted audit fields, never unknown sensitive values", async () => {
    const record = {
      id: owner,
      actorId: target,
      action: "account_suspended",
      targetType: "account",
      targetId: owner,
      occurredAt: "2026-11-27",
      password: "DoNotShow",
      token: "HiddenSecret",
    };
    vi.mocked(api.listAuditLogs).mockResolvedValue({
      auditLogs: [record],
      pagination: { ...pagination, total: 1, totalPages: 1 },
    });
    await open("audit");
    await screen.findByRole("cell", { name: "account_suspended" });
    expect(screen.queryByText("DoNotShow")).not.toBeInTheDocument();
    expect(screen.queryByText("HiddenSecret")).not.toBeInTheDocument();
  });
  it("shows empty results and retries network failures", async () => {
    vi.mocked(api.listAuditLogs)
      .mockRejectedValueOnce({ statusCode: 0, message: "Network unavailable" })
      .mockResolvedValue({ auditLogs: [], pagination });
    await open("audit");
    await screen.findByText("Network unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await screen.findByText("No matching records");
  });
});

describe("Repaired dashboard filters and loading", () => {
  it("sends the selected final-day inclusive instant unchanged, with its explicit offset", async () => {
    await open("bookings");
    await screen.findByText("No matching records");
    fill("Start date and time", "2026-12-01T00:00:00+02:00");
    fill(
      "End date and time",
      "2026-12-01T23:59:59.999+02:00",
    );
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() =>
      expect(api.listAdminBookings).toHaveBeenLastCalledWith(
        {
          page: 1,
          limit: 10,
          dateFrom: "2026-12-01T00:00:00+02:00",
          dateTo: "2026-12-01T23:59:59.999+02:00",
        },
        expect.any(AbortSignal),
      ),
    );
  });
  it("rejects date-only booking filters accessibly without issuing another API request", async () => {
    await open("bookings");
    await screen.findByText("No matching records");
    fill("End date and time", "2026-12-01");
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(
      screen.getByLabelText("End date and time"),
    ).toHaveAttribute("aria-invalid", "true");
    expect(api.listAdminBookings).toHaveBeenCalledTimes(1);
  });
  it("shows backend filter validation on the matching field and keeps the general failure", async () => {
    vi.mocked(api.listAccounts).mockRejectedValue({
      statusCode: 400,
      message: "Invalid role filter",
      error: [{ field: "role", messages: ["Choose a supported role"] }],
    });
    await open("accounts");
    await screen.findByText("Choose a supported role");
    expect(screen.getByLabelText("Role")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByText("Invalid role filter")).toBeInTheDocument();
  });
  it("reloading identical airline parameters hides stale rows and blocks duplicate requests until completion", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({
      ...admin,
      role: "Airline Moderator",
    });
    const first: FlightManifest = {
      flight: {
        flightId: target,
        flightNumber: "OLD1",
        departureAirport: "CAI",
        arrivalAirport: "LHR",
        departureLocalDate: "2030-12-05",
        status: "Scheduled",
      },
      cabins: [],
      items: [],
      total: 0,
      page: 1,
      limit: 10,
      totalPages: 0,
    };
    let finish!: (value: FlightManifest) => void;
    vi.mocked(api.listFlightBookings)
      .mockResolvedValueOnce(first)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    await open("flight-bookings");
    fill("Assigned-airline flight ID", target);
    const load = screen.getByRole("button", { name: "Load flight bookings" });
    fireEvent.click(load);
    await screen.findByText(/OLD1/);
    fireEvent.click(load);
    await screen.findByText("Loading provider records…");
    expect(load).toBeDisabled();
    expect(screen.queryByText(/OLD1/)).not.toBeInTheDocument();
    fireEvent.submit(load.closest("form")!);
    expect(api.listFlightBookings).toHaveBeenCalledTimes(2);
    finish({ ...first, flight: { ...first.flight, flightNumber: "NEW1" } });
    await screen.findByText(/NEW1/);
    expect(load).toBeEnabled();
  });
  it("reloading identical hotel parameters hides stale reservations during a delayed response", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({
      ...admin,
      role: "Hotel Moderator",
    });
    const first: HotelReservations = {
      items: [
        {
          id: owner,
          bookingReference: "OLD-HOTEL",
          guestName: "Traveler Moscow",
          status: "Confirmed",
          checkIn: "2026-12-01",
          checkOut: "2026-12-02",
          rooms: [],
        },
      ],
    };
    let finish!: (value: HotelReservations) => void;
    vi.mocked(api.listHotelReservations)
      .mockResolvedValueOnce(first)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
    await open("hotel-reservations");
    fill("Assigned hotel ID", target);
    const load = screen.getByRole("button", {
      name: "Load hotel reservations",
    });
    fireEvent.click(load);
    await screen.findByText("OLD-HOTEL");
    expect(screen.getByText("Traveler Moscow")).toBeInTheDocument();
    fireEvent.click(load);
    await screen.findByText("Loading provider records…");
    expect(load).toBeDisabled();
    expect(screen.queryByText("OLD-HOTEL")).not.toBeInTheDocument();
    fireEvent.submit(load.closest("form")!);
    expect(api.listHotelReservations).toHaveBeenCalledTimes(2);
    finish({ items: [] });
    await screen.findByText("No hotel reservations");
    expect(load).toBeEnabled();
  });
});

describe("Provider-scoped views", () => {
  it("loads only the selected airline flight and renders server-provided cabin/passenger data", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({
      ...admin,
      role: "Airline Moderator",
    });
    vi.mocked(api.listFlightBookings).mockResolvedValue({
      flight: {
        flightId: target,
        flightNumber: "MS1",
        departureAirport: "CAI",
        arrivalAirport: "LHR",
        departureLocalDate: "2030-12-05",
        status: "Scheduled",
      },
      cabins: [{ cabinId: owner, type: "Economy", seatsRemaining: 2 }],
      items: [
        {
          bookingId: owner,
          bookingReference: "REF1",
          status: "Confirmed",
          seats: 1,
          segment: "Outbound",
          cabin: { type: "Economy" },
          passengers: [
            {
              passengerId: owner,
              firstName: "Test",
              lastName: "Passenger",
              seatId: "12A",
            },
          ],
        },
      ],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
    await open("flight-bookings");
    expect(api.listFlightBookings).not.toHaveBeenCalled();
    const flightPicker = screen.getByRole("combobox", { name: "Assigned flight" });
    fireEvent.focus(flightPicker);
    fireEvent.change(flightPicker, { target: { value: "TA100" } });
    await screen.findByRole("option", { name: /TA100/ });
    fireEvent.click(screen.getByRole("option", { name: /TA100/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Load flight bookings" }),
    );
    await screen.findByText(/Test Passenger/);
    expect(api.listFlightBookings).toHaveBeenCalledWith(
      target,
      { page: 1, limit: 10, status: undefined },
      expect.any(AbortSignal),
    );
    const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:manifest") });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.download).toBe("passengers-MS1-2030-12-05.csv");
    });
    fireEvent.click(screen.getByRole("button", { name: "Download passenger list (CSV)" }));
    await waitFor(() => expect(api.downloadFlightPassengersCsv).toHaveBeenCalledWith(target));
    await waitFor(() => expect(click).toHaveBeenCalled());
    click.mockRestore();
    if (originalCreate) Object.defineProperty(URL, "createObjectURL", originalCreate);
    else Reflect.deleteProperty(URL, "createObjectURL");
    if (originalRevoke) Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
    else Reflect.deleteProperty(URL, "revokeObjectURL");
    expect(api.listHotelReservations).not.toHaveBeenCalled();
    expect(api.listAccounts).not.toHaveBeenCalled();
  });
  it("honors backend assignment denial without retrying through admin or public endpoints", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({
      ...admin,
      role: "Hotel Moderator",
    });
    vi.mocked(api.listHotelReservations).mockRejectedValue({ statusCode: 403 });
    await open("hotel-reservations");
    fill("Assigned hotel ID", target);
    fireEvent.click(
      screen.getByRole("button", { name: "Load hotel reservations" }),
    );
    await screen.findByText("Dashboard access unavailable");
    expect(api.listHotelReservations).toHaveBeenCalledTimes(1);
    expect(api.listAdminBookings).not.toHaveBeenCalled();
  });
  it("paginates assigned hotel reservations in ten-item pages", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({
      ...admin,
      role: "Hotel Moderator",
    });
    vi.mocked(api.listHotelReservations).mockResolvedValue({ items: Array.from({ length: 25 }, (_, index) => ({
      id: `reservation-${index + 1}`,
      bookingReference: `HOTEL${index + 1}`,
      guestName: `Guest ${index + 1}`,
      status: "Confirmed",
      checkIn: "2026-12-01",
      checkOut: "2026-12-02",
      rooms: [],
    })) });
    await open("hotel-reservations");
    fill("Assigned hotel ID", target);
    fireEvent.click(
      screen.getByRole("button", { name: "Load hotel reservations" }),
    );
    await screen.findByText("HOTEL1");
    const pagination = screen.getByRole("navigation", { name: "Results pagination" });
    expect(pagination).toHaveTextContent("Page 1 of 3");
    expect(screen.getAllByText(/^HOTEL\d+$/)).toHaveLength(10);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(pagination).toHaveTextContent("Page 2 of 3");
    expect(screen.getByText("HOTEL11")).toBeInTheDocument();
    expect(screen.queryByText("HOTEL1")).not.toBeInTheDocument();
    expect(api.listHotelReservations).toHaveBeenCalledTimes(1);
    expect(api.listHotelReservations).toHaveBeenCalledWith(
      target,
      expect.any(AbortSignal),
    );
    expect(
      screen.getByRole("link", { name: "View existing hotel details" }),
    ).toHaveAttribute("href", `/hotels/${target}`);
  });
  it("confirms provider cancellation, requests a full refund, and refreshes the reservation state", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({
      ...admin,
      role: "Hotel Moderator",
    });
    const reservation = {
      id: target,
      bookingReference: "HOTEL-CANCEL-1",
      guestName: "Traveler Moscow",
      status: "Confirmed",
      checkIn: "2030-12-01",
      checkOut: "2030-12-03",
      rooms: [],
    };
    vi.mocked(api.listHotelReservations)
      .mockResolvedValueOnce({ items: [reservation] })
      .mockResolvedValueOnce({ items: [{ ...reservation, status: "Cancelled" }] });
    await open("hotel-reservations");
    fill("Assigned hotel ID", target);
    fireEvent.click(screen.getByRole("button", { name: "Load hotel reservations" }));
    await screen.findByText("HOTEL-CANCEL-1");
    fireEvent.click(screen.getByRole("button", { name: "Cancel · full refund" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel reservation" }));
    await screen.findByText(/A full refund has been requested for the guest/);
    expect(api.cancelHotelReservationByProvider).toHaveBeenCalledWith(target);
    await waitFor(() => expect(screen.getByText("Cancelled")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Cancel · full refund" })).not.toBeInTheDocument();
  });
  it("keeps the confirmed reservation visible when the backend rejects cancellation", async () => {
    vi.mocked(api.getDashboardUser).mockResolvedValue({
      ...admin,
      role: "Hotel Moderator",
    });
    vi.mocked(api.listHotelReservations).mockResolvedValue({ items: [{
      id: target,
      bookingReference: "HOTEL-CANCEL-2",
      guestName: "Traveler Moscow",
      status: "Confirmed",
      checkIn: "2030-12-01",
      checkOut: "2030-12-03",
      rooms: [],
    }] });
    vi.mocked(api.cancelHotelReservationByProvider).mockRejectedValueOnce({
      statusCode: 409,
      message: "Only confirmed reservations can be cancelled by the hotel",
    });
    await open("hotel-reservations");
    fill("Assigned hotel ID", target);
    fireEvent.click(screen.getByRole("button", { name: "Load hotel reservations" }));
    await screen.findByText("HOTEL-CANCEL-2");
    fireEvent.click(screen.getByRole("button", { name: "Cancel · full refund" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel reservation" }));
    expect(await screen.findByText("Only confirmed reservations can be cancelled by the hotel")).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(api.listHotelReservations).toHaveBeenCalledTimes(1);
  });
});
