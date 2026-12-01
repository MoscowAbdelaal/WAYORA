import { apiClient } from "./client";
import type {
  BookingMoney,
  FlightBookingDraft,
  FlightBookingSummary,
} from "../../types/booking-summary";
import type {
  BookingPolicyReview,
  PolicyAcceptanceReceipt,
  PolicyBookingType,
} from "../../types/booking-policies";

export async function getFlightBookingSummary(
  draft: FlightBookingDraft,
): Promise<FlightBookingSummary> {
  return apiClient.post<FlightBookingSummary>(
    "/flight-bookings/summary",
    draft,
    { cache: "no-store" },
  );
}

export interface FlightBookingHold {
  id: string;
  totalAmount: BookingMoney;
  holdExpiresAt: string | null;
}

export function holdFlightBooking(
  draft: FlightBookingDraft,
  idempotencyKey: string,
) {
  return apiClient.post<FlightBookingHold>("/flight-bookings", draft, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
}

export function getBookingPolicies(
  type: PolicyBookingType,
  id: string,
  signal: AbortSignal,
) {
  return apiClient.get<BookingPolicyReview>(
    `/bookings/${type}/${encodeURIComponent(id)}/policies`,
    undefined,
    {
      cache: "no-store",
      signal,
    },
  );
}

export function acceptBookingPolicies(
  type: PolicyBookingType,
  id: string,
  revision: string,
  signal: AbortSignal,
) {
  return apiClient.post<PolicyAcceptanceReceipt>(
    `/bookings/${type}/${encodeURIComponent(id)}/accept-policies`,
    { accepted: true, revision },
    { signal },
  );
}
