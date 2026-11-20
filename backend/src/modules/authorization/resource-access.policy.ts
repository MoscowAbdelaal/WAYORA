import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { UserRole } from '../auth/schemas/user.schema';

export interface AccessActor {
  id: string;
  role: UserRole;
}

export interface ProviderModeratorActor extends AccessActor {
  /** Resolve this from trusted account/provider data; never accept it from the request body. */
  assignedProviderId?: string;
}

@Injectable()
export class ResourceAccessPolicy {
  assertOwnBooking(actor: AccessActor, bookingOwnerId: string): void {
    if (actor.role !== UserRole.RegisteredUser) {
      throw new ForbiddenException('This booking access is reserved for registered users');
    }
    if (actor.id !== bookingOwnerId) throw new NotFoundException('Booking not found');
  }

  assertAdminBookingAccess(actor: AccessActor): void {
    if (actor.role !== UserRole.Administrator) {
      throw new ForbiddenException('Administrator access is required');
    }
  }

  assertAirlineModeratorBookingAccess(
    actor: ProviderModeratorActor,
    bookingAirlineId: string,
  ): void {
    if (actor.role !== UserRole.AirlineModerator) {
      throw new ForbiddenException('Airline moderator access is required');
    }
    if (!actor.assignedProviderId || actor.assignedProviderId !== bookingAirlineId) {
      throw new NotFoundException('Booking not found');
    }
  }

  /** Airline profiles are public, so a mismatch is a 403 rather than a concealing 404 (FLT-01). */
  assertAirlineModeratorProfileAccess(actor: ProviderModeratorActor, airlineId: string): void {
    if (actor.role !== UserRole.AirlineModerator) {
      throw new ForbiddenException('Airline moderator access is required');
    }
    if (!actor.assignedProviderId || actor.assignedProviderId !== airlineId) {
      throw new ForbiddenException('Airline moderators can edit only their own airline profile');
    }
  }

  /** Hotel profiles are public; hotel moderators may edit only their assigned hotel. */
  assertHotelModeratorProfileAccess(actor: ProviderModeratorActor, hotelId: string): void {
    if (actor.role !== UserRole.HotelModerator) {
      throw new ForbiddenException('Hotel moderator access is required');
    }
    if (!actor.assignedProviderId || actor.assignedProviderId !== hotelId) {
      throw new ForbiddenException('Hotel moderators can edit only their own hotel profile');
    }
  }

  assertHotelModeratorReservationAccess(
    actor: ProviderModeratorActor,
    reservationHotelId: string,
  ): void {
    if (actor.role !== UserRole.HotelModerator) {
      throw new ForbiddenException('Hotel moderator access is required');
    }
    if (!actor.assignedProviderId || actor.assignedProviderId !== reservationHotelId) {
      throw new NotFoundException('Reservation not found');
    }
  }

  /** Hotel profiles are retrievable, so a mismatch is a 403 rather than a concealing 404 (HTL-01). */
  assertHotelModeratorProfileAccess(actor: ProviderModeratorActor, hotelId: string): void {
    if (actor.role !== UserRole.HotelModerator) {
      throw new ForbiddenException('Hotel moderator access is required');
    }
    if (!actor.assignedProviderId || actor.assignedProviderId !== hotelId) {
      throw new ForbiddenException('Hotel moderators can edit only their assigned hotel profile');
    }
  }

  assertPrivateItineraryAccess(actor: AccessActor, itineraryOwnerId: string): void {
    // All authenticated roles may manage their own itineraries; no role bypasses ownership.
    if (actor.id !== itineraryOwnerId) throw new NotFoundException('Itinerary not found');
  }
}
