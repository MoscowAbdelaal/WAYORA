import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { FlightBookingReadService } from '../flight-bookings/flight-booking-read.service';
import { HotelReservationReadService } from '../hotel-bookings/hotel-reservation-read.service';
import type { UpcomingConfirmedBookingChecker } from './deactivation-integration';

@Injectable()
export class AccountDeactivationBookingChecker implements UpcomingConfirmedBookingChecker {
  constructor(
    @Optional() private readonly flightBookings?: FlightBookingReadService,
    @Optional() private readonly hotelReservations?: HotelReservationReadService,
  ) {}

  async hasUpcomingConfirmedBooking(userId: string, asOf: Date): Promise<boolean> {
    if (!this.flightBookings || !this.hotelReservations) {
      throw new ServiceUnavailableException(
        'Account deactivation is not ready until flight and hotel booking integrations are configured',
      );
    }
    const [hasFlight, hasHotelReservation] = await Promise.all([
      this.flightBookings.hasUpcomingConfirmedBooking(userId, asOf),
      this.hotelReservations.hasUpcomingConfirmedBooking(userId, asOf),
    ]);
    return hasFlight || hasHotelReservation;
  }
}
