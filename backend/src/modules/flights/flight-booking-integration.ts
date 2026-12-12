import type { ClientSession } from 'mongoose';
import { TripType } from './round-trip';
import type { PlatformMoney } from '../../common/currency/platform-money';

/**
 * Contracts the flight-booking module (FLT-22/FLT-23) implements so that flight editing (FLT-05) and
 * cancellation (FLT-06) can respect bookings without the Flights module owning booking data. Register
 * implementations through `FlightsModule.forRoot({ imports, providers })`.
 */

/**
 * Applies an airline cancellation to a flight's bookings (FLT-06). Called inside the same MongoDB
 * transaction that moves the flight from Scheduled to Cancelled, so every write must use `session`.
 * It must cancel Confirmed bookings, release pending holds (Pending Payment bookings), and request a
 * 100% refund through PAY-03 for each cancelled Confirmed booking, at most once per booking.
 */
export const FLIGHT_CANCELLATION_HANDLER = 'FLIGHT_CANCELLATION_HANDLER';

export interface FlightCancellationOutcome {
  /** Confirmed bookings now Cancelled, each with its PAY-03 refund request. */
  cancelledBookings: { bookingId: string; userId: string; refundId: string; refundAmount: PlatformMoney }[];
  /** Pending Payment bookings whose seat holds were released. */
  releasedBookings: { bookingId: string; userId: string; seats: number }[];
}

export interface FlightCancellationHandler {
  handleFlightCancelled(input: { flightId: string; cancelledAt: Date }, session: ClientSession): Promise<FlightCancellationOutcome>;
}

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

/** Checks the full booking history before a scheduled flight's route is edited (FLT-05). */
export const FLIGHT_BOOKING_EDIT_GUARD = 'FLIGHT_BOOKING_EDIT_GUARD';

export interface FlightBookingEditGuard {
  /** Includes every booking state and both legs; use the transaction session for race-safe route edits. */
  hasAnyBooking(flightId: string, session?: ClientSession): Promise<boolean>;
}

/**
 * Round-trip booking contract (FLT-12), defined here for FLT-19/21/22/23/26 to implement; nothing in the
 * Flights module consumes it. A round-trip search result provides every identifier in it. Rules (full text in
 * docs/api/round-trip-booking-contract.md):
 * - a round trip is ONE booking with two flight segments, ONE payment and ONE booking reference;
 * - both segments use the same passengers (one seat each per segment) and are held/confirmed in one transaction;
 * - the pairing must satisfy isRoundTripCompatible() (round-trip.ts) again at booking time;
 * - the round trip is cancelled as a whole: one segment cannot be cancelled on its own through user cancellation;
 * - the refund for cancelling the round trip uses the OUTBOUND segment's cancellation tier (FLT-09).
 */
export interface FlightSegmentSelection {
  flightId: string;
  cabinId: string;
}

export type FlightTripSelection =
  | { tripType: TripType.OneWay; outbound: FlightSegmentSelection; passengers: number }
  | { tripType: TripType.RoundTrip; outbound: FlightSegmentSelection; return: FlightSegmentSelection; passengers: number };

export type RoundTripSelection = Extract<FlightTripSelection, { tripType: TripType.RoundTrip }>;
