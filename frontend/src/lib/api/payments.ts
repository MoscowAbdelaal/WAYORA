import type { PolicyBookingType } from "../../types/booking-policies";
import { apiClient } from "./client";

export interface PaymentView {
  id: string;
  bookingType: PolicyBookingType;
  bookingId: string;
  status: "Pending" | "Failed" | "Succeeded" | "Cancelled" | "Refund Required";
  amount: number;
  currency: string;
  holdExpiresAt: string;
  refundStatus: "Pending" | "Refunded" | "Failed" | null;
}

export interface PaymentCheckout extends PaymentView {
  checkoutUrl: string | null;
  clientSecret: string | null;
}

export function startPayment(
  bookingType: PolicyBookingType,
  bookingId: string,
  signal?: AbortSignal,
) {
  return apiClient.post<PaymentCheckout>(
    "/payments",
    { bookingType, bookingId },
    { signal, cache: "no-store" },
  );
}

export function retryPayment(id: string) {
  return apiClient.post<PaymentCheckout>(
    `/payments/${encodeURIComponent(id)}/retry`,
    undefined,
    { cache: "no-store" },
  );
}

export function getPayment(id: string, signal?: AbortSignal) {
  return apiClient.get<PaymentView>(
    `/payments/${encodeURIComponent(id)}`,
    undefined,
    { signal, cache: "no-store" },
  );
}

export function verifyCheckout(id: string, signal?: AbortSignal) {
  return apiClient.post<PaymentView>(
    `/payments/${encodeURIComponent(id)}/verify`,
    undefined,
    { signal, cache: "no-store" },
  );
}
