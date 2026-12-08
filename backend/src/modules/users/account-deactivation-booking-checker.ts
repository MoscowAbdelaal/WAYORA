import { Injectable } from '@nestjs/common';
import { FlightBookingReadService } from '../flight-bookings/flight-booking-read.service';
import { HotelReservationReadService } from '../hotel-bookings/hotel-reservation-read.service';
import type { UpcomingConfirmedBookingChecker } from './deactivation-integration';

@Injectable()
export class AccountDeactivationBookingChecker implements UpcomingConfirmedBookingChecker {
  constructor(
    private readonly flightBookings: FlightBookingReadService,
    private readonly hotelReservations: HotelReservationReadService,
  ) {}

  async hasUpcomingConfirmedBooking(userId: string, asOf: Date): Promise<boolean> {
    const [hasFlight, hasHotelReservation] = await Promise.all([
      this.flightBookings.hasUpcomingConfirmedBooking(userId, asOf),
      this.hotelReservations.hasUpcomingConfirmedBooking(userId, asOf),
    ]);
    return hasFlight || hasHotelReservation;
  }
}
