/**
 * Flight statuses (FLT-30, docs/architecture/database-conventions.md §4). New flights start as
 * Scheduled; transitions to Departed and Cancelled are enforced by FLT-30 and FLT-06.
 */
import { ConflictException } from '@nestjs/common';

export enum FlightStatus {
  Scheduled = 'Scheduled',
  Departed = 'Departed',
  Cancelled = 'Cancelled',
}

/**
 * Query fragment every flight search (FLT-11) and inventory write (FLT-22 holds, FLT-23 confirmation)
 * must include, so Cancelled and Departed flights are never listed and can never take seats.
 */
export const BOOKABLE_FLIGHT_FILTER = { status: FlightStatus.Scheduled } as const;

/** Only Scheduled flights can be edited (FLT-05, FLT-30); other statuses are a 409 conflict. */
export function assertFlightEditable(status: FlightStatus): void {
  if (status !== FlightStatus.Scheduled) {
    throw new ConflictException(`Only Scheduled flights can be edited; this flight is ${status}`);
  }
}
