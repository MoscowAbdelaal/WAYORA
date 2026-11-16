import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '../auth/schemas/user.schema';
import { ResourceAccessPolicy } from './resource-access.policy';

describe('ResourceAccessPolicy', () => {
  const policy = new ResourceAccessPolicy();

  it('allows registered users to access only their own bookings', () => {
    expect(() => policy.assertOwnBooking(actor('user-1', UserRole.RegisteredUser), 'user-1'))
      .not.toThrow();
    expect(() => policy.assertOwnBooking(actor('user-1', UserRole.RegisteredUser), 'user-2'))
      .toThrow(NotFoundException);
  });

  it('allows administrators through the ACC-17 admin booking scope only', () => {
    expect(() => policy.assertAdminBookingAccess(actor('admin-1', UserRole.Administrator)))
      .not.toThrow();
    expect(() => policy.assertOwnBooking(actor('admin-1', UserRole.Administrator), 'user-2'))
      .toThrow(ForbiddenException);
    expect(() => policy.assertAdminBookingAccess(actor('user-1', UserRole.RegisteredUser)))
      .toThrow(ForbiddenException);
  });

  it('allows airline moderators to access bookings for their assigned airline only', () => {
    const moderator = providerActor('airline-mod-1', UserRole.AirlineModerator, 'airline-1');
    expect(() => policy.assertAirlineModeratorBookingAccess(moderator, 'airline-1')).not.toThrow();
    expect(() => policy.assertAirlineModeratorBookingAccess(moderator, 'airline-2'))
      .toThrow(NotFoundException);
    expect(() => policy.assertAirlineModeratorBookingAccess(
      providerActor('airline-mod-2', UserRole.AirlineModerator),
      'airline-1',
    )).toThrow(NotFoundException);
  });

  it('allows airline moderators to edit only their assigned airline profile', () => {
    const moderator = providerActor('airline-mod-1', UserRole.AirlineModerator, 'airline-1');
    expect(() => policy.assertAirlineModeratorProfileAccess(moderator, 'airline-1')).not.toThrow();
    expect(() => policy.assertAirlineModeratorProfileAccess(moderator, 'airline-2'))
      .toThrow(ForbiddenException);
    expect(() => policy.assertAirlineModeratorProfileAccess(
      providerActor('airline-mod-2', UserRole.AirlineModerator),
      'airline-1',
    )).toThrow(ForbiddenException);
    expect(() => policy.assertAirlineModeratorProfileAccess(
      providerActor('admin-1', UserRole.Administrator, 'airline-1'),
      'airline-1',
    )).toThrow(ForbiddenException);
  });

  it('allows hotel moderators to edit only their assigned hotel profile', () => {
    const moderator = providerActor('hotel-mod-1', UserRole.HotelModerator, 'hotel-1');
    expect(() => policy.assertHotelModeratorProfileAccess(moderator, 'hotel-1')).not.toThrow();
    expect(() => policy.assertHotelModeratorProfileAccess(moderator, 'hotel-2'))
      .toThrow(ForbiddenException);
    expect(() => policy.assertHotelModeratorProfileAccess(
      providerActor('hotel-mod-2', UserRole.HotelModerator),
      'hotel-1',
    )).toThrow(ForbiddenException);
    expect(() => policy.assertHotelModeratorProfileAccess(
      providerActor('admin-1', UserRole.Administrator, 'hotel-1'),
      'hotel-1',
    )).toThrow(ForbiddenException);
  });

  it('allows hotel moderators to access reservations for their assigned hotel only', () => {
    const moderator = providerActor('hotel-mod-1', UserRole.HotelModerator, 'hotel-1');
    expect(() => policy.assertHotelModeratorReservationAccess(moderator, 'hotel-1')).not.toThrow();
    expect(() => policy.assertHotelModeratorReservationAccess(moderator, 'hotel-2'))
      .toThrow(NotFoundException);
    expect(() => policy.assertHotelModeratorReservationAccess(
      providerActor('hotel-mod-2', UserRole.HotelModerator),
      'hotel-1',
    )).toThrow(NotFoundException);
  });

  it.each(Object.values(UserRole))('allows %s to access only their own private itineraries', (role) => {
    expect(() => policy.assertPrivateItineraryAccess(
      actor('user-1', role),
      'user-1',
    )).not.toThrow();
    expect(() => policy.assertPrivateItineraryAccess(
      actor('user-1', role),
      'user-2',
    )).toThrow(NotFoundException);
    expect(() => policy.assertPrivateItineraryAccess(
      actor('admin-1', UserRole.Administrator),
      'user-1',
    )).toThrow(NotFoundException);
  });
});

function actor(id: string, role: UserRole) {
  return { id, role };
}

function providerActor(id: string, role: UserRole, assignedProviderId?: string) {
  return { id, role, assignedProviderId };
}
