/**
 * Contracts the flight-booking module (FLT-22/FLT-23) implements so that flight editing (FLT-05) can
 * respect bookings without the Flights module owning booking data. Register implementations through
 * `FlightsModule.forRoot({ imports, providers })`, as in docs/architecture/flight-editing-integration.md.
 */

/** Releases holds whose 10-minute window has passed, decrementing `cabins.heldSeats` (FLT-22). */
export const FLIGHT_SEAT_HOLD_RELEASER = 'FLIGHT_SEAT_HOLD_RELEASER';

export interface FlightSeatHoldReleaser {
  releaseExpiredHolds(flightId: string): Promise<void>;
}

/** Lists Confirmed bookings on a flight so schedule changes can be notified (FLT-05, GEN-01). */
export const FLIGHT_BOOKING_NOTIFICATION_SOURCE = 'FLIGHT_BOOKING_NOTIFICATION_SOURCE';

export interface ConfirmedFlightBooking {
  bookingId: string;
  /** The registered user who made the booking; passengers are not accounts (FLT-19). */
  userId: string;
}

export interface FlightBookingNotificationSource {
  /** Bookings whose status is Confirmed; other states must not be returned. */
  listConfirmedBookings(flightId: string): Promise<ConfirmedFlightBooking[]>;
}
