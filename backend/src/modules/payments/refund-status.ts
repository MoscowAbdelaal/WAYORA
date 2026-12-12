/** Refund statuses exposed to users (PAY-03 #57). */
export enum RefundStatus {
  Pending = 'Pending',
  Refunded = 'Refunded',
  Failed = 'Failed',
}

export enum RefundReason {
  /** Provider-initiated cancellation, which always refunds 100% (FLT-06). */
  FlightCancelledByAirline = 'flight_cancelled_by_airline',
  HotelCancelledByProvider = 'hotel_cancelled_by_provider',
  PaidAfterHold = 'paid_after_hold',
  UserCancellation = 'user_cancellation',
  FareAdjustment = 'fare_adjustment',
}

export enum RefundBookingType {
  Flight = 'flight',
  Hotel = 'hotel',
}
