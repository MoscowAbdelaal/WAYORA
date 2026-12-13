import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FlightBookingSummaryPage from "./page";
import {
  acceptBookingPolicies,
  getBookingPolicies,
  getFlightBookingSummary,
  holdFlightBooking,
} from "../../../lib/api/bookings";
import {
  saveFlightBookingDraft,
  FLIGHT_PAYMENT_HANDOFF_EVENT,
  FLIGHT_PAYMENT_HANDOFF_KEY,
} from "../../../lib/booking-draft";
import type {
  FlightBookingDraft,
  FlightBookingSummary,
} from "../../../types/booking-summary";
import type { BookingPolicyReview } from "../../../types/booking-policies";
import { getFlightBooking, selectFlightBookingSeat } from "../../../lib/api/flight-bookings";
import type { FlightBookingRecord } from "../../../lib/api/flight-bookings";
import { getFlightSeatMap } from "../../../lib/api/flights";

const { push, back } = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, back }) }));
vi.mock("../../../lib/api/bookings", () => ({
  getFlightBookingSummary: vi.fn(),
  holdFlightBooking: vi.fn(),
  getBookingPolicies: vi.fn(),
  acceptBookingPolicies: vi.fn(),
}));
vi.mock("../../../lib/api/flight-bookings", () => ({ getFlightBooking: vi.fn(), selectFlightBookingSeat: vi.fn() }));
vi.mock("../../../lib/api/flights", () => ({ listAirports: vi.fn().mockResolvedValue([]), getFlightSeatMap: vi.fn() }));

const draft: FlightBookingDraft = {
  tripType: "one-way",
  flightId: "flight-1",
  cabinId: "cabin-1",
  passengers: [
    {
      firstName: "Sara",
      lastName: "Ali",
      email: "sara@example.com",
      dateOfBirth: "1990-04-10",
      passportOrIdNumber: "A12345678",
      extraBags: 0,
      extraBagWeightsKg: [],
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

const policyReview: BookingPolicyReview = {
  bookingType: "flight",
  bookingId: "booking-1",
  revision: "revision-1",
  segments: [
    {
      direction: "outbound",
      flightNumber: "MS777",
      airlineName: "Wayora Air",
      cancellationPolicy: {
        configured: true,
        version: 1,
        tiers: [{ daysBeforeDeparture: 7, refundPercentage: 50 }],
      },
      baggagePolicy: {
        freeBaggageAllowance: 1,
        maxWeightPerBagKg: 23,
        maxExtraBagsPerPassenger: 2,
        extraBagPrice: 5_000,
        currency: "EGP",
      },
    },
  ],
};

describe("flight booking summary route (FLT-21)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    vi.clearAllMocks();
    vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
    vi.spyOn(HTMLDialogElement.prototype, "close").mockImplementation(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
    vi.mocked(getFlightSeatMap).mockResolvedValue({ flightId: "flight-1", cabins: [{ cabinId: "cabin-1", type: "Economy", seatLetters: ["A", "B", "C", "D", "E", "F"], rows: 1, seats: [{ seatId: "1A", row: 1, letter: "A", available: true }, { seatId: "1B", row: 1, letter: "B", available: false }] }] });
    vi.mocked(selectFlightBookingSeat).mockResolvedValue({ bookingId: "booking-1", direction: "outbound", passengerId: "passenger-1", flightId: "flight-1", cabinId: "cabin-1", seatId: "1A" });
  });

  it("requires an available seat before showing provider policies and handing off payment", async () => {
    saveFlightBookingDraft(draft);
    vi.mocked(getFlightBookingSummary).mockResolvedValue(summary);
    vi.mocked(holdFlightBooking).mockResolvedValue({
      id: "booking-1",
      totalAmount: summary.priceBreakdown.total,
      holdExpiresAt: new Date(Date.now() + 600_000).toISOString(),
    });
    vi.mocked(getFlightBooking).mockResolvedValue(heldBooking());
    vi.mocked(getBookingPolicies).mockResolvedValue(policyReview);
    vi.mocked(acceptBookingPolicies)
      .mockRejectedValueOnce({
        statusCode: 503,
        message: "Acceptance is unavailable.",
      })
      .mockResolvedValueOnce({
        ...policyReview,
        acceptedAt: "2026-11-20T12:00:00.000Z",
      });
    const paymentRequested = vi.fn();
    window.addEventListener(FLIGHT_PAYMENT_HANDOFF_EVENT, paymentRequested, {
      once: true,
    });
    render(<FlightBookingSummaryPage />);

    expect(
      await screen.findByRole("heading", {
        name: "Review your flight booking",
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue to seat selection" }));
    expect(await screen.findByRole("dialog", { name: "Choose your seats" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue to provider policies" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "1B, unavailable" })).toBeDisabled();
    fireEvent.click(await screen.findByRole("button", { name: "1A, available" }));
    await waitFor(() => expect(selectFlightBookingSeat).toHaveBeenCalledWith("booking-1", "passenger-1", "1A", "outbound"));
    fireEvent.click(screen.getByRole("button", { name: "Continue to provider policies" }));
    const proceed = await screen.findByRole("button", {
      name: "Proceed to payment",
    });
    expect(holdFlightBooking).toHaveBeenCalledWith(draft, expect.any(String));
    expect(getFlightBooking).toHaveBeenCalledWith("booking-1");
    expect(
      screen.getByText("50% refund from 7 days before departure"),
    ).toBeInTheDocument();
    expect(screen.getByText(/23 kg per bag/)).toBeInTheDocument();
    expect(proceed).toBeDisabled();
    expect(acceptBookingPolicies).not.toHaveBeenCalled();
    expect(paymentRequested).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(proceed);
    expect(acceptBookingPolicies).toHaveBeenCalledWith(
      "flight",
      "booking-1",
      "revision-1",
      expect.any(AbortSignal),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Acceptance is unavailable.",
    );
    expect(paymentRequested).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(FLIGHT_PAYMENT_HANDOFF_KEY)).toBeNull();
    fireEvent.click(proceed);
    await waitFor(() =>
      expect(screen.getByRole("status")).toHaveTextContent(
        "ready for the payment step",
      ),
    );
    expect(
      JSON.parse(sessionStorage.getItem(FLIGHT_PAYMENT_HANDOFF_KEY)!),
    ).toEqual({ bookingId: "booking-1", draft, summary });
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

  it("keeps the payment path closed when the server summary is unavailable, then retries the preview", async () => {
    saveFlightBookingDraft(draft);
    vi.mocked(getFlightBookingSummary)
      .mockRejectedValueOnce({ statusCode: 503, message: "Summary is temporarily unavailable." })
      .mockResolvedValueOnce(summary);
    render(<FlightBookingSummaryPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Summary is temporarily unavailable.");
    expect(screen.queryByRole("heading", { name: "Review your flight booking" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue to seat selection" })).not.toBeInTheDocument();
    expect(holdFlightBooking).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("heading", { name: "Review your flight booking" })).toBeInTheDocument();
    expect(getFlightBookingSummary).toHaveBeenCalledTimes(2);
    expect(holdFlightBooking).not.toHaveBeenCalled();
  });
});

function heldBooking(): FlightBookingRecord {
  return {
    id: "booking-1", bookingReference: "WYA12345", tripType: "one-way", status: "Pending Payment",
    segments: [{ direction: "outbound", flight: { id: "flight-1", flightNumber: "MS777", airline: { name: "Wayora Air", code: "WA" }, departureAirport: "CAI", arrivalAirport: "LHR", departureTime: "2030-02-01T10:00:00Z", arrivalTime: "2030-02-01T14:00:00Z" }, cabin: { id: "cabin-1", type: "Economy" } }],
    passengers: [{ id: "passenger-1", firstName: "Sara", lastName: "Ali", email: "sara@example.com", extraBags: 0, seats: [] }],
    totalAmount: { value: 25_000, currency: "EGP" }, createdAt: "2030-01-01T00:00:00.000Z", holdExpiresAt: new Date(Date.now() + 600_000).toISOString(),
  };
}
