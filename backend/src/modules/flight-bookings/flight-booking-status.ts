/** Flight booking lifecycle states (GEN-11 #96, database-conventions.md §4). */
export enum FlightBookingStatus {
  PendingPayment = 'Pending Payment',
  Confirmed = 'Confirmed',
  Completed = 'Completed',
  Expired = 'Expired',
  Cancelled = 'Cancelled',
}

export enum FlightBookingCloseReason {
  /** The airline cancelled the flight (FLT-06). */
  FlightCancelled = 'flight_cancelled',
  UserCancelled = 'user_cancelled',
}
