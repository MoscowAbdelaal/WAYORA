/**
 * Round-trip rules shared by search (FLT-12) and the booking workflow (FLT-21/22/23), which must recheck
 * the same pairing rule when the user books the selected segments.
 */

export enum TripType {
  OneWay = 'one-way',
  RoundTrip = 'round-trip',
}

/** Identifier of the outbound/return pairing rule, returned in round-trip search responses. */
export const ROUND_TRIP_COMPATIBILITY_RULE = 'return-departs-after-outbound-arrives';

export const ROUND_TRIP_COMPATIBILITY_DESCRIPTION =
  'A return option can be combined with an outbound option only if the return departureTime is later than the ' +
  'outbound arrivalTime (both UTC). Same-day returns are allowed when this holds; no minimum gap is required.';

/** True when `returnFlight` can be booked together with `outbound` as one round trip. Compares UTC instants. */
export function isRoundTripCompatible(outbound: { arrivalTime: Date }, returnFlight: { departureTime: Date }): boolean {
  return returnFlight.departureTime.getTime() > outbound.arrivalTime.getTime();
}
