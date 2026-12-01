import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FlightBookingCancellation } from "./flight-booking-records";
import { cancelFlightBooking, quoteFlightCancellation } from "../../lib/api/flight-bookings";

vi.mock("../../lib/api/flight-bookings", () => ({
  cancelFlightBooking: vi.fn(), quoteFlightCancellation: vi.fn(),
  getFlightBooking: vi.fn(), listFlightBookings: vi.fn(),
}));

describe("FlightBookingCancellation", () => {
  it("requires a quote before cancelling and suppresses a repeated submit", async () => {
    vi.mocked(quoteFlightCancellation).mockResolvedValue({ refundPercentage: 75, refundAmount: { value: 7500, currency: "EGP" } });
    let finish!: (result: { bookingId: string; status: "Cancelled"; cancelledAt: string; refund: null; refundPercentage: number; refundAmount: { value: number; currency: string } }) => void;
    vi.mocked(cancelFlightBooking).mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const onCancelled = vi.fn();
    render(<FlightBookingCancellation id="booking-1" onCancelled={onCancelled} />);
    fireEvent.click(screen.getByRole("button", { name: "Check cancellation refund" }));
    expect(await screen.findByText(/Estimated refund/)).toHaveTextContent("75%");
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm cancellation" }));
    await waitFor(() => expect(cancelFlightBooking).toHaveBeenCalledTimes(1));
    finish({ bookingId: "booking-1", status: "Cancelled", cancelledAt: new Date().toISOString(), refund: null, refundPercentage: 0, refundAmount: { value: 0, currency: "EGP" } });
    await waitFor(() => expect(onCancelled).toHaveBeenCalledTimes(1));
  });
});
