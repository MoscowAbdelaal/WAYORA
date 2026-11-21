import { ConflictException } from '@nestjs/common';
import { HotelReservationStatus } from './hotel-reservation-status';

/**
 * Allowed hotel reservation changes (GEN-11).
 * Creation writes Pending Payment and is not a transition.
 * Repeating the current status is handled by the caller and is not a new transition.
 * Completed, Cancelled, and Expired do not move again.
 */
const NEXT_STATUS: Record<HotelReservationStatus, readonly HotelReservationStatus[]> = {
  [HotelReservationStatus.PendingPayment]: [HotelReservationStatus.Confirmed, HotelReservationStatus.Expired],
  [HotelReservationStatus.Confirmed]: [HotelReservationStatus.Completed, HotelReservationStatus.Cancelled],
  [HotelReservationStatus.Completed]: [],
  [HotelReservationStatus.Cancelled]: [],
  [HotelReservationStatus.Expired]: [],
};

export function canTransitionHotelReservation(from: HotelReservationStatus, to: HotelReservationStatus): boolean {
  return from !== to && NEXT_STATUS[from].includes(to);
}

/** Rejects a status change that is not in the lifecycle. A matching status is not a change. */
export function assertHotelReservationTransition(from: HotelReservationStatus, to: HotelReservationStatus): void {
  if (from === to) return;
  if (!NEXT_STATUS[from].includes(to)) {
    throw new ConflictException(`A reservation that is ${from} cannot become ${to}`);
  }
}
