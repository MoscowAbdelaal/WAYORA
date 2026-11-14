import { apiClient } from "./client";
import type {
  FlightBookingDraft,
  FlightBookingSummary,
} from "../../types/booking-summary";

export async function getFlightBookingSummary(
  draft: FlightBookingDraft,
): Promise<FlightBookingSummary> {
  return apiClient.post<FlightBookingSummary>(
    "/flight-bookings/summary",
    draft,
    { cache: "no-store" },
  );
}
