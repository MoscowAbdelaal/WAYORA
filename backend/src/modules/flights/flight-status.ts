/**
 * Flight status rules (FLT-30, docs/architecture/database-conventions.md §4), in one place.
 *
 * Statuses: new flights start as Scheduled (FLT-03). The only transitions are Scheduled -> Cancelled
 * (FLT-06) and Scheduled -> Departed (once the departure time is reached); Cancelled and Departed are final.
 *
 * The stored status can lag behind time: the departure job (FlightDepartureJob) writes Departed every
 * minute, but every operation must use the *effective* status, which treats a Scheduled flight whose UTC
 * departure time is at or before `now` as Departed. Only UTC instants are compared, never local times.
 */
import { ConflictException } from '@nestjs/common';

export enum FlightStatus {
  Scheduled = 'Scheduled',
  Departed = 'Departed',
  Cancelled = 'Cancelled',
}

/** The minimal flight fields status rules need. */
export interface FlightStatusFields {
  status: FlightStatus;
  departureTime: Date;
}

/** The only permitted transitions; Cancelled and Departed are final. */
export const FLIGHT_STATUS_TRANSITIONS: Readonly<Record<FlightStatus, readonly FlightStatus[]>> = {
  [FlightStatus.Scheduled]: [FlightStatus.Cancelled, FlightStatus.Departed],
  [FlightStatus.Cancelled]: [],
  [FlightStatus.Departed]: [],
};

/** Stored status, except a Scheduled flight is Departed from its departure instant onwards. */
export function effectiveFlightStatus(flight: FlightStatusFields, now: Date): FlightStatus {
  if (flight.status === FlightStatus.Scheduled && flight.departureTime.getTime() <= now.getTime()) {
    return FlightStatus.Departed;
  }
  return flight.status;
}

/** Actions that require an effectively Scheduled flight. */
export type FlightAction = 'edit' | 'configure cabins' | 'cancel' | 'book' | 'select seats';

const ACTION_REJECTIONS: Record<FlightAction, (status: FlightStatus) => string> = {
  edit: (status) => `Only Scheduled flights can be edited; this flight is ${status}`,
  'configure cabins': (status) => `Cabins can only be configured for Scheduled flights; this flight is ${status}`,
  cancel: (status) => `Only Scheduled flights can be cancelled; this flight is ${status}`,
  book: (status) => `This flight is ${status} and cannot be booked`,
  'select seats': (status) => `Seats can only be selected on Scheduled flights; this flight is ${status}`,
};

export function canFlightTransition(from: FlightStatus, to: FlightStatus): boolean {
  return FLIGHT_STATUS_TRANSITIONS[from].includes(to);
}

/** Statuses a flight may be in to move to `to` (e.g. only Scheduled can become Departed). */
export function flightStatusesThatCanBecome(to: FlightStatus): FlightStatus[] {
  return Object.values(FlightStatus).filter((from) => canFlightTransition(from, to));
}

/**
 * Whether `action` is allowed at `now`. Every action needs an effectively Scheduled flight; cancelling is
 * additionally the Scheduled -> Cancelled transition, so it follows the transition table.
 */
export function isFlightActionAllowed(flight: FlightStatusFields, action: FlightAction, now: Date): boolean {
  const status = effectiveFlightStatus(flight, now);
  return action === 'cancel' ? canFlightTransition(status, FlightStatus.Cancelled) : status === FlightStatus.Scheduled;
}

/** Throws 409 naming the effective status when `action` is not allowed at `now`. */
export function assertFlightAllows(flight: FlightStatusFields, action: FlightAction, now: Date): void {
  if (!isFlightActionAllowed(flight, action, now)) {
    throw new ConflictException(ACTION_REJECTIONS[action](effectiveFlightStatus(flight, now)));
  }
}

/**
 * Database condition for an effectively Scheduled flight at `now`. Every search (FLT-11), edit (FLT-04/05/08),
 * cancellation (FLT-06) and inventory write (FLT-22 holds, FLT-23 confirmation) must include it in the same
 * query or atomic update, so a flight that departs or is cancelled concurrently can never be matched.
 */
export function bookableFlightFilter(now: Date) {
  return { status: FlightStatus.Scheduled, departureTime: { $gt: now } };
}

/** Swagger text for the 409 that every status-guarded endpoint returns. */
export const FLIGHT_STATUS_CONFLICT_DOC =
  'The flight is not effectively Scheduled (FLT-30): it is Cancelled or Departed, or its departure time has been ' +
  'reached even if the departure job has not recorded Departed yet. The message names the status, e.g. ' +
  '"... this flight is Departed".';

/** Swagger text describing the status lifecycle, for endpoints that return or depend on a status. */
export const FLIGHT_STATUS_RULES_DOC =
  'Flight statuses (FLT-30): Scheduled, Cancelled, Departed. New flights are Scheduled. The only transitions are ' +
  'Scheduled -> Cancelled (POST /api/flights/{id}/cancel) and Scheduled -> Departed (from the UTC departure instant); ' +
  'Cancelled and Departed are final, and no endpoint accepts a status from the client. A Scheduled flight whose ' +
  'departure time has been reached is treated and reported as Departed everywhere; a background job also records ' +
  'Departed in the database every minute.';
