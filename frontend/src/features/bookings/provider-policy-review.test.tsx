import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  acceptBookingPolicies,
  getBookingPolicies,
} from "../../lib/api/bookings";
import type { BookingPolicyReview } from "../../types/booking-policies";
import { ProviderPolicyReview } from "./provider-policy-review";

vi.mock("../../lib/api/bookings", () => ({
  getBookingPolicies: vi.fn(),
  acceptBookingPolicies: vi.fn(),
}));

const hotelReview: BookingPolicyReview = {
  bookingType: "hotel",
  bookingId: "reservation-1",
  revision: "old-revision",
  hotelId: "hotel-1",
  hotelName: "Cairo Hotel",
  policies: {
    checkInTime: "15:00",
    checkOutTime: "11:00",
    cancellationPolicy: {
      configured: true,
      version: 1,
      tiers: [{ daysBeforeCheckIn: 3, refundPercentage: 70 }],
    },
  },
};

describe("ProviderPolicyReview (PAY-02)", () => {
  it("shows hotel terms and requires a fresh checkbox confirmation when those terms change", async () => {
    const updatedReview = {
      ...hotelReview,
      revision: "new-revision",
      policies: { ...hotelReview.policies, checkInTime: "16:00" },
    };
    vi.mocked(getBookingPolicies)
      .mockResolvedValueOnce(hotelReview)
      .mockResolvedValueOnce(updatedReview);
    vi.mocked(acceptBookingPolicies)
      .mockRejectedValueOnce({
        statusCode: 409,
        message: "The provider policies changed.",
      })
      .mockResolvedValueOnce({
        bookingType: "hotel",
        bookingId: "reservation-1",
        revision: "new-revision",
        acceptedAt: "2026-11-20T12:00:00.000Z",
      });
    render(
      <ProviderPolicyReview bookingType="hotel" bookingId="reservation-1" />,
    );

    expect(await screen.findByText("15:00")).toBeInTheDocument();
    expect(screen.getByText("11:00")).toBeInTheDocument();
    expect(screen.getByText(/70% refund.*check-in/)).toBeInTheDocument();
    const accept = screen.getByRole("button", { name: "Accept policies" });
    expect(accept).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(accept);

    expect(await screen.findByText("16:00")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Accept policies" }),
    ).toBeDisabled();
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Accept policies" }));

    expect(
      await screen.findByText("Your policy acceptance has been recorded."),
    ).toBeInTheDocument();
    expect(acceptBookingPolicies).toHaveBeenLastCalledWith(
      "hotel",
      "reservation-1",
      "new-revision",
      expect.any(AbortSignal),
    );
  });
});
