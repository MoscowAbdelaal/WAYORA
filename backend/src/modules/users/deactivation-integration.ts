import { AccountStatus } from '../auth/schemas/user.schema';

export const UPCOMING_CONFIRMED_BOOKING_CHECKER = Symbol(
  'UPCOMING_CONFIRMED_BOOKING_CHECKER',
);

/** Implemented by the flight and hotel modules using their real booking models. */
export interface UpcomingConfirmedBookingChecker {
  hasUpcomingConfirmedBooking(userId: string, asOf: Date): Promise<boolean>;
}

/** Public posts and public itineraries must not be shown for deactivated authors. */
export function isPublicContentAuthorVisible(status?: AccountStatus | string | null): boolean {
  return status !== AccountStatus.Deactivated;
}

/** Comments and reviews retain their records while hiding the deactivated author's identity. */
export function publicAuthorLabel(name: string, status?: AccountStatus | string | null): string {
  return status === AccountStatus.Deactivated ? 'Deleted user' : name;
}
