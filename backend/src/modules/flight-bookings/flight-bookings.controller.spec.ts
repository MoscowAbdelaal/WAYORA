import { GUARDS_METADATA } from '@nestjs/common/constants';
import { AccessTokenGuard } from '../auth/access-token.guard';
import { UserRole } from '../auth/schemas/user.schema';
import { RoleGuard } from '../authorization/role.guard';
import { REQUIRED_ROLES_METADATA } from '../authorization/roles.decorator';
import { FlightBookingsController } from './flight-bookings.controller';

describe('FlightBookingsController authorization (FLT-22)', () => {
  it('requires an authenticated registered user for hold creation', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, FlightBookingsController.prototype.create) as Function[];
    const roles = Reflect.getMetadata(REQUIRED_ROLES_METADATA, FlightBookingsController.prototype.create) as UserRole[];
    expect(guards).toEqual([AccessTokenGuard, RoleGuard]);
    expect(roles).toEqual([UserRole.RegisteredUser]);
  });

  it('requires an authenticated registered user for booking summary preview', () => {
    const guards = Reflect.getMetadata(GUARDS_METADATA, FlightBookingsController.prototype.createSummary) as Function[];
    const roles = Reflect.getMetadata(REQUIRED_ROLES_METADATA, FlightBookingsController.prototype.createSummary) as UserRole[];
    expect(guards).toEqual([AccessTokenGuard, RoleGuard]);
    expect(roles).toEqual([UserRole.RegisteredUser]);
  });
});
