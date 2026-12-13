import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BookingSummaryView } from "./booking-summary-view";
import type { FlightBookingSummary } from "../../types/booking-summary";

const summary: FlightBookingSummary = {
  tripType: "round-trip",
  passengers: [
    {
      firstName: "Sara",
      lastName: "Ali",
      email: "sara@example.com",
      extraBagWeightsKg: [12.5],
      extraBags: 1,
      baggageFee: { value: 1_000, currency: "EGP" },
    },
  ],
  segments: ["outbound", "return"].map((direction) => ({
    direction: direction as "outbound" | "return",
    flight: {
      id: direction,
      flightNumber: direction === "outbound" ? "MS777" : "MS778",
      airline: { name: "Wayora Air", code: "WA" },
      departureAirport: "CAI",
      arrivalAirport: "LHR",
      departureTime: "2030-02-01T10:00:00Z",
      arrivalTime: "2030-02-01T14:00:00Z",
    },
    cabin: {
      id: "cabin",
      type: "Economy",
      pricePerPassenger: { value: 25_000, currency: "EGP" },
    },
    fare: { value: 25_000, currency: "EGP" },
    extraBaggage: {
      value: 500,
      currency: "EGP",
      maxWeightPerBagKg: 23,
      passengers: [
        { passengerIndex: 0, firstName: "Sara", lastName: "Ali", bags: 1, weightsKg: [12.5] },
      ],
    },
  })),
  priceBreakdown: {
    fare: { value: 50_000, currency: "EGP" },
    extraBaggage: { value: 1_000, currency: "EGP" },
    total: { value: 51_000, currency: "EGP" },
  },
};

describe("BookingSummaryView (FLT-21)", () => {
  it("shows both flights, all passenger and baggage details, backend totals, and explicit actions", () => {
    const onBack = vi.fn();
    const onProceed = vi.fn();
    render(
      <BookingSummaryView
        summary={summary}
        airportTimeZones={{ CAI: "Africa/Cairo", LHR: "Europe/London" }}
        onBack={onBack}
        onReviewPolicies={onProceed}
      />,
    );

    expect(
      screen.getByRole("heading", { name: "Review your flight booking" }),
    ).toBeInTheDocument();
    expect(screen.getByText("MS777", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("MS778", { exact: false })).toBeInTheDocument();
    expect(screen.getByText("Sara Ali")).toBeInTheDocument();
    expect(screen.getAllByText(/1 extra bag/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/12.5 kg/).length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: "Price breakdown" })).toBeInTheDocument();
    expect(screen.getByText(/EGP\s*510\.00/)).toBeInTheDocument();
    expect(screen.getAllByText(/CAI local time/)).toHaveLength(2);
    expect(screen.getAllByText(/LHR local time/)).toHaveLength(2);
    expect(screen.getAllByText(/Africa\/Cairo/)).toHaveLength(2);
    expect(screen.getAllByText(/12:00 EET/)).toHaveLength(2);

    fireEvent.click(
      screen.getByRole("button", { name: "Back to passenger details" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Continue to seat selection" }),
    );
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onProceed).toHaveBeenCalledTimes(1);
  });
});
