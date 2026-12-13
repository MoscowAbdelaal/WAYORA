import { describe, expect, it, vi } from "vitest";
import { apiClient } from "./client";
import { cancelFlightBooking, getFlightBooking, listFlightBookings, quoteFlightCancellation, selectFlightBookingSeat } from "./flight-bookings";

vi.mock("./client", () => ({ apiClient: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
describe("flight booking API", () => {
  it("uses owner-scoped list/detail and separate quote/confirm cancellation calls", async () => {
    await listFlightBookings(); await getFlightBooking("a/b"); await quoteFlightCancellation("a/b"); await cancelFlightBooking("a/b");
    expect(apiClient.get).toHaveBeenNthCalledWith(1, "/flight-bookings", undefined, expect.objectContaining({ cache: "no-store" }));
    expect(apiClient.get).toHaveBeenNthCalledWith(2, "/flight-bookings/a%2Fb", undefined, expect.objectContaining({ cache: "no-store" }));
    expect(apiClient.get).toHaveBeenNthCalledWith(3, "/flight-bookings/a%2Fb/cancellation-quote", undefined, expect.objectContaining({ cache: "no-store" }));
    expect(apiClient.post).toHaveBeenCalledWith("/flight-bookings/a%2Fb/cancel");
  });

  it("selects seats for the chosen passenger and booking segment", async () => {
    await selectFlightBookingSeat("booking/1", "passenger-1", "12A", "return");
    expect(apiClient.patch).toHaveBeenCalledWith("/flight-bookings/booking%2F1/seat", {
      passengerId: "passenger-1", seatId: "12A", direction: "return",
    });
  });
});
