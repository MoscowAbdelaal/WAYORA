import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDashboardUser } from "../../lib/api/dashboard";
import { DashboardLink } from "./dashboard-link";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("../../lib/api/dashboard", () => ({ getDashboardUser: vi.fn() }));
beforeEach(() => vi.resetAllMocks());
describe("Staff header entry", () => {
  it.each(["Administrator", "Airline Moderator", "Hotel Moderator"])(
    "exposes the entry for server-verified %s",
    async (role) => {
      vi.mocked(getDashboardUser).mockResolvedValue({
        id: "1",
        name: "Test",
        role,
        mustChangePassword: false,
      });
      render(<DashboardLink />);
      expect(
        await screen.findByRole("link", { name: "Staff dashboard" }),
      ).toHaveAttribute("href", "/dashboard");
    },
  );
  it("hides the entry for registered users", async () => {
    vi.mocked(getDashboardUser).mockResolvedValue({
      id: "1",
      name: "Test",
      role: "Registered User",
      mustChangePassword: false,
    });
    render(<DashboardLink />);
    await waitFor(() => expect(getDashboardUser).toHaveBeenCalled());
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
  it("hides the entry for guests or expired sessions", async () => {
    vi.mocked(getDashboardUser).mockRejectedValue({ statusCode: 401 });
    render(<DashboardLink />);
    await waitFor(() => expect(getDashboardUser).toHaveBeenCalled());
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});
