/**
 * HTL-06 boundary implemented by the hotel booking module. The booking module is the
 * authority for reservation status and must treat Confirmed reservations and active
 * Pending Payment holds as inventory claims.
 */
export const HOTEL_ROOM_RESERVATION_GUARD = Symbol('HOTEL_ROOM_RESERVATION_GUARD');

export type ActiveHotelReservationStatus = 'Confirmed' | 'Pending Payment';

export interface HotelRoomReservationGuard {
  /** Serialize this operation with reservation creation, confirmation, cancellation and expiry for the room. */
  withInventoryLock<T>(roomId: string, operation: () => Promise<T>): Promise<T>;
  activeOverlapStatus(
    roomId: string,
    startDate: string,
    endDate: string,
  ): Promise<ActiveHotelReservationStatus | undefined>;
  hasConfirmedReservationOverlap(roomId: string, startDate: string, endDate: string): Promise<boolean>;
  hasActiveReservation(roomId: string): Promise<boolean>;
  hasReservationHistory(roomId: string): Promise<boolean>;
}
