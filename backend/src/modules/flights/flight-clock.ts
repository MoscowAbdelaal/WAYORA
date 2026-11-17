/**
 * Source of the current time for flight status rules (FLT-30). Injected so tests can move time without
 * waiting; production uses the system clock.
 */
export const FLIGHT_CLOCK = 'FLIGHT_CLOCK';

export interface FlightClock {
  now(): Date;
}

export const systemFlightClock: FlightClock = { now: () => new Date() };
