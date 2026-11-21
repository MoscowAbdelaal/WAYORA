import { ConflictException } from '@nestjs/common';
import { assertHotelReservationTransition, canTransitionHotelReservation } from './hotel-reservation-lifecycle';
import { HotelReservationStatus } from './hotel-reservation-status';

const { PendingPayment, Confirmed, Completed, Cancelled, Expired } = HotelReservationStatus;

describe('hotel reservation lifecycle (GEN-11)', () => {
  it.each([
    [PendingPayment, Confirmed],
    [PendingPayment, Expired],
    [Confirmed, Completed],
    [Confirmed, Cancelled],
  ])('allows %s to become %s', (from, to) => {
    expect(canTransitionHotelReservation(from, to)).toBe(true);
    expect(() => assertHotelReservationTransition(from, to)).not.toThrow();
  });

  it.each([
    [PendingPayment, Completed],
    [PendingPayment, Cancelled],
    [Confirmed, PendingPayment],
    [Confirmed, Expired],
    [Completed, Confirmed],
    [Completed, Cancelled],
    [Cancelled, Confirmed],
    [Cancelled, Completed],
    [Expired, Confirmed],
    [Expired, PendingPayment],
    [Expired, Cancelled],
  ])('rejects %s becoming %s', (from, to) => {
    expect(canTransitionHotelReservation(from, to)).toBe(false);
    expect(() => assertHotelReservationTransition(from, to)).toThrow(ConflictException);
  });

  it('treats the same status as no transition', () => {
    for (const status of Object.values(HotelReservationStatus)) {
      expect(canTransitionHotelReservation(status, status)).toBe(false);
      expect(() => assertHotelReservationTransition(status, status)).not.toThrow();
    }
  });
});
