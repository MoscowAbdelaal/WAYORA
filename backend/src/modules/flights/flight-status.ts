/**
 * Flight statuses (FLT-30, docs/architecture/database-conventions.md §4). New flights start as
 * Scheduled; transitions to Departed and Cancelled are enforced by FLT-30 and FLT-06.
 */
export enum FlightStatus {
  Scheduled = 'Scheduled',
  Departed = 'Departed',
  Cancelled = 'Cancelled',
}
