/**
 * Booking lifecycle values supported by the current backend.
 * Payment integration is not present yet, so new reservations remain PendingPayment.
 */
export enum BookingStatus {
  PendingPayment = 'PendingPayment',
  Cancelled = 'Cancelled',
}
