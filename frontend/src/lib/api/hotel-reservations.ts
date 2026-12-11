import type { BookingMoney } from "../../types/booking-summary";
import type { BookingPolicyReview } from "../../types/booking-policies";
import type { HotelReview, StayRoomOffer } from "../../types/hotels";
import { apiClient } from "./client";
import type { PaymentView } from "./payments";

export interface StayDates {
  checkIn: string;
  checkOut: string;
}

export type StayRoom = Omit<StayRoomOffer, "id">;

export interface RoomGuests {
  roomId: string;
  adults: number;
  children: number[];
}

export interface HotelReservationRequest extends StayDates {
  hotelId: string;
  rooms: RoomGuests[];
}

export type CancellationQuote = {
  refundAmount: BookingMoney;
  refundPercentage: number;
};

export type ReservationRefund = {
  id: string;
  amount: BookingMoney;
  status: NonNullable<PaymentView["refundStatus"]>;
};

export interface HotelReservation extends StayDates {
  id: string;
  bookingReference: string;
  hotelId: string;
  hotelName?: string | null;
  city: { name: string };
  country: { name: string };
  status: "Pending Payment" | "Confirmed" | "Completed" | "Cancelled" | "Expired";
  nights: number;
  rooms: Array<StayRoom & RoomGuests>;
  totalAmount: BookingMoney;
  holdExpiresAt: string;
  confirmedAt?: string;
  payment?: Pick<PaymentView, "id" | "status">;
  refund?: ReservationRefund;
  acceptedPolicies?: Extract<BookingPolicyReview, { bookingType: "hotel" }>["policies"];
  reviewStatus?: "eligible" | "submitted";
  review?: HotelReview;
}

export type ReservationGroups = Record<"upcoming" | "past" | "cancelled", HotelReservation[]>;

const noCache = { cache: "no-store" } as const;
const bookingsPath = "/hotel-bookings";
const reservationApiPath = (id: string) => `${bookingsPath}/${encodeURIComponent(id)}`;

export function createHotelReservation(input: HotelReservationRequest, key: string) {
  return apiClient.post<HotelReservation>(bookingsPath, input, { headers: { "Idempotency-Key": key } });
}

export function listHotelReservations(signal?: AbortSignal) {
  return apiClient.get<ReservationGroups>(bookingsPath, undefined, { ...noCache, signal });
}

export function getHotelReservation(id: string, signal?: AbortSignal) {
  return apiClient.get<HotelReservation>(reservationApiPath(id), undefined, { ...noCache, signal });
}

export function quoteHotelCancellation(id: string) {
  return apiClient.get<CancellationQuote>(`${reservationApiPath(id)}/cancellation-quote`, undefined, noCache);
}

export function cancelHotelReservation(id: string) {
  return apiClient.post<CancellationQuote & { status: "Cancelled"; refund: ReservationRefund | null }>(`${reservationApiPath(id)}/cancel`);
}

export function submitHotelReview(id: string, review: { rating: number; text?: string }) {
  return apiClient.post<HotelReview>(`${reservationApiPath(id)}/review`, review);
}

export function updateHotelReview(reviewId: string, changes: { rating?: number; text?: string }) {
  return apiClient.patch<HotelReview>(`/reviews/${encodeURIComponent(reviewId)}`, changes);
}

export function deleteHotelReview(reviewId: string) {
  return apiClient.delete<{ deleted: true }>(`/reviews/${encodeURIComponent(reviewId)}`);
}
