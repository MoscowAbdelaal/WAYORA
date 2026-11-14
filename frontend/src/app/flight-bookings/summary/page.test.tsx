import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FlightBookingSummaryPage from "./page";
import { getFlightBookingSummary } from "../../../lib/api/bookings";
import {
  saveFlightBookingDraft,
  FLIGHT_PAYMENT_HANDOFF_EVENT,
  FLIGHT_PAYMENT_HANDOFF_KEY,
} from "../../../lib/booking-draft";
import type {
  FlightBookingDraft,
  FlightBookingSummary,
} from "../../../types/booking-summary";

const { push, back } = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, back }) }));
vi.mock("../../../lib/api/bookings", () => ({
  getFlightBookingSummary: vi.fn(),
}));

const draft: FlightBookingDraft = {
  tripType: "one-way",
  flightId: "flight-1",
  cabinId: "cabin-1",
  passengers: [
    {
      firstName: "Sara",
      lastName: "Ali",
      email: "sara@example.com",
      extraBags: 0,
    },
  ],
};
const summary = {
  tripType: "one-way",
  passengers: [
    { ...draft.passengers[0], baggageFee: { value: 0, currency: "EGP" } },
  ],
  segments: [
    {
      direction: "outbound",
      flight: {
        id: "flight-1",
        flightNumber: "MS777",
        airline: { name: "Wayora Air", code: "WA" },
        departureAirport: "CAI",
        arrivalAirport: "LHR",
        departureTime: "2030-02-01T10:00:00Z",
        arrivalTime: "2030-02-01T14:00:00Z",
      },
      cabin: {
        id: "cabin-1",
        type: "Economy",
        pricePerPassenger: { value: 25_000, currency: "EGP" },
      },
      fare: { value: 25_000, currency: "EGP" },
      extraBaggage: {
        value: 0,
        currency: "EGP",
        passengers: [
          { passengerIndex: 0, firstName: "Sara", lastName: "Ali", bags: 0 },
        ],
      },
    },
  ],
  priceBreakdown: {
    fare: { value: 25_000, currency: "EGP" },
    extraBaggage: { value: 0, currency: "EGP" },
    total: { value: 25_000, currency: "EGP" },
  },
} as unknown as FlightBookingSummary;

describe("flight booking summary route (FLT-21)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it("loads the backend summary and stores the reviewed handoff on payment action", async () => {
    saveFlightBookingDraft(draft);
    vi.mocked(getFlightBookingSummary).mockResolvedValue(summary);
    const paymentRequested = vi.fn();
    window.addEventListener(FLIGHT_PAYMENT_HANDOFF_EVENT, paymentRequested);
    render(<FlightBookingSummaryPage />);

    expect(
      await screen.findByRole("heading", {
        name: "Review your flight booking",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Proceed to payment" }));
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "ready for the payment step",
      ),
    );
    expect(
      JSON.parse(sessionStorage.getItem(FLIGHT_PAYMENT_HANDOFF_KEY)!).summary,
    ).toEqual(summary);
    expect(paymentRequested).toHaveBeenCalledTimes(1);
    window.removeEventListener(FLIGHT_PAYMENT_HANDOFF_EVENT, paymentRequested);
  });

  it("blocks payment when the saved draft is missing or incomplete", async () => {
    render(<FlightBookingSummaryPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "booking details are missing or incomplete",
    );
    expect(
      screen.queryByRole("button", { name: "Proceed to payment" }),
    ).not.toBeInTheDocument();
    expect(getFlightBookingSummary).not.toHaveBeenCalled();
  });
});
