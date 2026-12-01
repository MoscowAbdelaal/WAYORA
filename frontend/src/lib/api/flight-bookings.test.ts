import { describe, expect, it, vi } from "vitest";
import { apiClient } from "./client";
import { cancelFlightBooking, getFlightBooking, listFlightBookings, quoteFlightCancellation } from "./flight-bookings";

vi.mock("./client", () => ({ apiClient: { get: vi.fn(), post: vi.fn() } }));
describe("flight booking API", () => {
  it("uses owner-scoped list/detail and separate quote/confirm cancellation calls", async () => {
    await listFlightBookings(); await getFlightBooking("a/b"); await quoteFlightCancellation("a/b"); await cancelFlightBooking("a/b");
    expect(apiClient.get).toHaveBeenNthCalledWith(1, "/flight-bookings", undefined, expect.objectContaining({ cache: "no-store" }));
    expect(apiClient.get).toHaveBeenNthCalledWith(2, "/flight-bookings/a%2Fb", undefined, expect.objectContaining({ cache: "no-store" }));
    expect(apiClient.get).toHaveBeenNthCalledWith(3, "/flight-bookings/a%2Fb/cancellation-quote", undefined, expect.objectContaining({ cache: "no-store" }));
    expect(apiClient.post).toHaveBeenCalledWith("/flight-bookings/a%2Fb/cancel");
  });
});
