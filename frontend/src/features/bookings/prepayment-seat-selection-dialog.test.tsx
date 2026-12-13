import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PrepaymentSeatSelectionDialog, isSeatSelectionComplete, requiresSeat } from "./prepayment-seat-selection-dialog";
import { getFlightSeatMap } from "../../lib/api/flights";
import { selectFlightBookingSeat, type FlightBookingRecord } from "../../lib/api/flight-bookings";
import type { FlightBookingDraft } from "../../types/booking-summary";

vi.mock("../../lib/api/flights", () => ({ getFlightSeatMap: vi.fn() }));
vi.mock("../../lib/api/flight-bookings", () => ({ selectFlightBookingSeat: vi.fn() }));

describe("pre-payment flight seat selection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
    vi.spyOn(HTMLDialogElement.prototype, "close").mockImplementation(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
    vi.mocked(getFlightSeatMap).mockImplementation(async (flightId) => flightId === "return-flight" ? ({
      flightId,
      cabins: [{ cabinId: "business-cabin", type: "Business", seatLetters: ["A", "C", "D", "F"], rows: 1, seats: ["A", "C", "D", "F"].map((letter) => ({ seatId: `1${letter}`, row: 1, letter, available: letter !== "F" })) }],
    }) : ({
      flightId,
      cabins: [{ cabinId: "economy-cabin", type: "Economy", seatLetters: ["A", "B", "C", "D", "E", "F"], rows: 1, seats: ["A", "B", "C", "D", "E", "F"].map((letter) => ({ seatId: `1${letter}`, row: 1, letter, available: letter !== "F" })) }],
    }));
    vi.mocked(selectFlightBookingSeat).mockImplementation(async (_id, passengerId, seatId, direction = "outbound") => ({
      bookingId: "booking-1", direction, passengerId, flightId: direction === "outbound" ? "outbound-flight" : "return-flight", cabinId: direction === "outbound" ? "economy-cabin" : "business-cabin", seatId,
    }));
  });

  it("requires a seat for each adult on each segment, exempts infants, and reflects live cabin availability", async () => {
    const booking = roundTripBooking();
    const onSeatAssigned = vi.fn();
    render(<PrepaymentSeatSelectionDialog booking={booking} draft={roundTripDraft} airportTimeZones={{ CAI: "Africa/Cairo" }} onBack={vi.fn()} onComplete={vi.fn()} onSeatAssigned={onSeatAssigned} />);

    expect(await screen.findByText("0 of 2 required seats selected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Infant · no seat needed/ })).toBeDisabled();
    expect(screen.getByText("5 available seats for Economy")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "1F, unavailable" })).toBeDisabled();
    fireEvent.click(await screen.findByRole("button", { name: "1A, available" }));
    await waitFor(() => expect(selectFlightBookingSeat).toHaveBeenCalledWith("booking-1", "adult-1", "1A", "outbound"));
    expect(await screen.findByText("4 available seats for Economy")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Return" }));
    expect(await screen.findByText("1 of 2 required seats selected")).toBeInTheDocument();
    expect(await screen.findByRole("group", { name: "Business seats" })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "1C, available" }));
    await waitFor(() => expect(selectFlightBookingSeat).toHaveBeenCalledWith("booking-1", "adult-1", "1C", "return"));
    expect(onSeatAssigned).toHaveBeenCalledTimes(2);
    expect(await screen.findByText("2 of 2 required seats selected")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue to provider policies" })).toBeEnabled();
  });

  it("uses the departure airport's local date to decide whether an infant has turned two", () => {
    expect(requiresSeat("2028-12-01", "2030-12-01T22:30:00.000Z", "Africa/Cairo")).toBe(true);
    expect(requiresSeat("2029-12-02", "2030-12-01T22:30:00.000Z", "Africa/Cairo")).toBe(false);
  });

  it("does not consider missing required assignments complete", () => {
    expect(isSeatSelectionComplete(roundTripDraft, roundTripBooking(), { CAI: "Africa/Cairo" })).toBe(false);
  });
});

const roundTripDraft: FlightBookingDraft = {
  tripType: "round-trip", flightId: "outbound-flight", cabinId: "economy-cabin", returnFlightId: "return-flight", returnCabinId: "business-cabin",
  passengers: [
    { firstName: "Sara", lastName: "Ali", email: "sara@example.test", dateOfBirth: "1990-01-01", passportOrIdNumber: "P123", extraBags: 0, extraBagWeightsKg: [] },
    { firstName: "Baby", lastName: "Ali", email: "baby@example.test", dateOfBirth: "2029-05-01", passportOrIdNumber: "P456", extraBags: 0, extraBagWeightsKg: [] },
  ],
};

function roundTripBooking(): FlightBookingRecord {
  return {
    id: "booking-1", bookingReference: "WYA12345", tripType: "round-trip", status: "Pending Payment",
    segments: [
      { direction: "outbound", flight: { id: "outbound-flight", flightNumber: "MS777", airline: { name: "Wayora Air", code: "WA" }, departureAirport: "CAI", arrivalAirport: "LHR", departureTime: "2030-12-01T22:30:00.000Z", arrivalTime: "2030-12-02T02:30:00.000Z" }, cabin: { id: "economy-cabin", type: "Economy" } },
      { direction: "return", flight: { id: "return-flight", flightNumber: "MS778", airline: { name: "Wayora Air", code: "WA" }, departureAirport: "LHR", arrivalAirport: "CAI", departureTime: "2030-12-08T10:00:00.000Z", arrivalTime: "2030-12-08T14:00:00.000Z" }, cabin: { id: "business-cabin", type: "Business" } },
    ],
    passengers: [
      { id: "adult-1", firstName: "Sara", lastName: "Ali", email: "sara@example.test", extraBags: 0, seats: [] },
      { id: "infant-1", firstName: "Baby", lastName: "Ali", email: "baby@example.test", extraBags: 0, seats: [] },
    ],
    totalAmount: { value: 50_000, currency: "EGP" }, createdAt: "2030-01-01T00:00:00.000Z", holdExpiresAt: "2030-01-01T00:15:00.000Z",
  };
}
