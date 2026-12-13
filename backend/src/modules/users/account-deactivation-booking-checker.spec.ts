import { ServiceUnavailableException } from '@nestjs/common';
import { FlightBookingReadService } from '../flight-bookings/flight-booking-read.service';
import { HotelReservationReadService } from '../hotel-bookings/hotel-reservation-read.service';
import { AccountDeactivationBookingChecker } from './account-deactivation-booking-checker';

describe('AccountDeactivationBookingChecker', () => {
  const userId = '6712f8a64ed426807929a123';
  const asOf = new Date('2026-12-08T10:00:00.000Z');
  let flightBookings: { hasUpcomingConfirmedBooking: jest.Mock };
  let hotelReservations: { hasUpcomingConfirmedBooking: jest.Mock };

  beforeEach(() => {
    flightBookings = { hasUpcomingConfirmedBooking: jest.fn().mockResolvedValue(false) };
    hotelReservations = { hasUpcomingConfirmedBooking: jest.fn().mockResolvedValue(false) };
  });

  it('checks both booking sources for the same user and time', async () => {
    const checker = new AccountDeactivationBookingChecker(
      flightBookings as unknown as FlightBookingReadService,
      hotelReservations as unknown as HotelReservationReadService,
    );

    await expect(checker.hasUpcomingConfirmedBooking(userId, asOf)).resolves.toBe(false);
    expect(flightBookings.hasUpcomingConfirmedBooking).toHaveBeenCalledWith(userId, asOf);
    expect(hotelReservations.hasUpcomingConfirmedBooking).toHaveBeenCalledWith(userId, asOf);
  });

  it('blocks deactivation when either booking source has an upcoming confirmed booking', async () => {
    hotelReservations.hasUpcomingConfirmedBooking.mockResolvedValue(true);
    const checker = new AccountDeactivationBookingChecker(
      flightBookings as unknown as FlightBookingReadService,
      hotelReservations as unknown as HotelReservationReadService,
    );

    await expect(checker.hasUpcomingConfirmedBooking(userId, asOf)).resolves.toBe(true);
  });

  it('fails with service unavailable when booking modules are not registered', async () => {
    const checker = new AccountDeactivationBookingChecker();

    await expect(checker.hasUpcomingConfirmedBooking(userId, asOf))
      .rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
