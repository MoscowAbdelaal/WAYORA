import type { BookingMoney, FlightBookingDraft } from "../../types/booking-summary";
import { apiClient } from "./client";

export interface FlightBookingRecord {
  id: string;
  bookingReference: string;
  tripType: "one-way" | "round-trip";
  status: "Pending Payment" | "Confirmed" | "Completed" | "Expired" | "Cancelled";
  segments: Array<{ direction: "outbound" | "return"; flight: { id: string; flightNumber: string; airline: { name: string; code: string }; departureAirport: string; arrivalAirport: string; departureTime: string; arrivalTime: string }; cabin: { id: string; type: string } }>;
  seats?: number;
  passengers: Array<{ id: string; firstName: string; lastName: string; email: string; extraBags: number; extraBagWeightsKg?: number[]; seats?: Array<{ direction: 'outbound' | 'return'; seatId: string }> }>;
  totalAmount: BookingMoney;
  createdAt: string;
  holdExpiresAt: string | null;
  refund?: { id: string; amount: BookingMoney; status: "Pending" | "Refunded" | "Failed" };
}

export type FlightBookingGroups = Record<"upcoming" | "past" | "cancelled", FlightBookingRecord[]>;
export interface CancellationQuote { refundPercentage: number; refundAmount: BookingMoney }
export interface CancellationResult extends CancellationQuote { bookingId: string; status: "Cancelled"; cancelledAt: string; refund: FlightBookingRecord["refund"] | null }

export const listFlightBookings = (signal?: AbortSignal) => apiClient.get<FlightBookingGroups>("/flight-bookings", undefined, { cache: "no-store", signal });
export const getFlightBooking = (id: string, signal?: AbortSignal) => apiClient.get<FlightBookingRecord>(`/flight-bookings/${encodeURIComponent(id)}`, undefined, { cache: "no-store", signal });
export const downloadFlightETicket = (id: string) => apiClient.getBlob(`/flight-bookings/${encodeURIComponent(id)}/e-ticket`, { headers: { Accept: "application/pdf" } });
export const quoteFlightCancellation = (id: string) => apiClient.get<CancellationQuote>(`/flight-bookings/${encodeURIComponent(id)}/cancellation-quote`, undefined, { cache: "no-store" });
export const cancelFlightBooking = (id: string) => apiClient.post<CancellationResult>(`/flight-bookings/${encodeURIComponent(id)}/cancel`);

export type FlightChangeResponse = { id: string; bookingId: string; status: 'Pending Payment' | 'Applied' | 'Cancelled'; amountDifference: number; currency: string; checkoutUrl: string | null; clientSecret: string | null };
export function changeFlightBooking(id: string, replacementFlightId: string, replacementCabinId: string, idempotencyKey: string, direction: 'outbound' | 'return' = 'outbound') {
  return apiClient.patch<FlightChangeResponse>(`/flight-bookings/${encodeURIComponent(id)}/change-flight`, { replacementFlightId, replacementCabinId, direction }, { headers: { 'Idempotency-Key': idempotencyKey } });
}
export function verifyFlightBookingChange(id: string, changeId: string) {
  return apiClient.post<FlightChangeResponse>(`/flight-bookings/${encodeURIComponent(id)}/change-flight/${encodeURIComponent(changeId)}/verify`);
}

export function selectFlightBookingSeat(id: string, passengerId: string, seatId: string, direction: 'outbound' | 'return' = 'outbound') {
  return apiClient.patch<{ bookingId: string; direction: 'outbound' | 'return'; passengerId: string; flightId: string; cabinId: string; seatId: string }>(
    `/flight-bookings/${encodeURIComponent(id)}/seat`,
    { passengerId, seatId, direction },
  );
}

export function createPassengerDraft(input: Omit<FlightBookingDraft, "passengers">, passengers: FlightBookingDraft["passengers"]): FlightBookingDraft {
  return { ...input, passengers };
}
