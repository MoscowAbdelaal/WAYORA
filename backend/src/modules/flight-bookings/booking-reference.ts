import { randomInt } from 'node:crypto';

/** Upper-case letters and digits without the look-alikes 0/O and 1/I, so references can be read aloud or typed. */
export const BOOKING_REFERENCE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const BOOKING_REFERENCE_LENGTH = 8;
export const BOOKING_REFERENCE_PATTERN = /^[A-HJ-NP-Z2-9]{8}$/;

/**
 * A new random booking reference, e.g. `K7QM2XWD` (32^8 ≈ 10^12 possibilities). Uniqueness is guaranteed by the
 * unique index on `flight_bookings.bookingReference`; booking creation retries on the rare collision.
 */
export function generateBookingReference(): string {
  let reference = '';
  for (let index = 0; index < BOOKING_REFERENCE_LENGTH; index++) {
    reference += BOOKING_REFERENCE_ALPHABET[randomInt(BOOKING_REFERENCE_ALPHABET.length)];
  }
  return reference;
}

/** Indirection used by booking creation, so tests can force a reference collision. */
export const bookingReferences = { next: generateBookingReference };
