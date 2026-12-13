import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import NewFlightBookingPage from "./page";

const { notFound } = vi.hoisted(() => ({
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/navigation", () => ({ notFound }));
vi.mock("../../../components/auth/protected-route", () => ({
  ProtectedRoute: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("../../../features/bookings/passenger-details", () => ({
  PassengerDetails: ({ selection }: { selection: Record<string, unknown> }) => (
    <pre>{JSON.stringify(selection)}</pre>
  ),
}));

describe("new flight booking route", () => {
  it("renders the booking form for a valid flight-search selection", async () => {
    const page = await NewFlightBookingPage({
      searchParams: Promise.resolve({
        tripType: "one-way",
        flightId: "flight-1",
        cabinId: "cabin-1",
        passengers: "2",
      }),
    });

    render(page);
    expect(screen.getByText('{"tripType":"one-way","flightId":"flight-1","cabinId":"cabin-1","passengers":2}')).toBeInTheDocument();
  });

  it("returns not found when no flight selection is supplied", async () => {
    await expect(
      NewFlightBookingPage({ searchParams: Promise.resolve({}) }),
    ).rejects.toThrow("NEXT_NOT_FOUND");
  });
});
