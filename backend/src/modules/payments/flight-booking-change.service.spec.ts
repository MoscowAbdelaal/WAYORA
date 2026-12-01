import { ConflictException, NotFoundException } from '@nestjs/common';
import { FlightBookingChangeService } from './flight-booking-change.service';
import { UserRole } from '../auth/schemas/user.schema';

describe('FlightBookingChangeService (FLT-27)', () => {
  const service = new FlightBookingChangeService({} as any, {} as any, {} as any, {} as any, undefined, undefined, undefined);
  const user = { id: '507f1f77bcf86cd799439011', role: UserRole.RegisteredUser } as any;

  it('rejects malformed IDs before touching persistence', async () => {
    await expect(service.request(user, 'bad', 'bad', 'bad', 'retry')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects non-user actors', async () => {
    await expect(service.request({ ...user, role: UserRole.Administrator }, '507f1f77bcf86cd799439012', '507f1f77bcf86cd799439013', '507f1f77bcf86cd799439014', 'retry')).rejects.toBeInstanceOf(ConflictException);
  });

  it('requires a printable idempotency key', async () => {
    await expect(service.request(user, '507f1f77bcf86cd799439012', '507f1f77bcf86cd799439013', '507f1f77bcf86cd799439014', '')).rejects.toThrow('Idempotency-Key');
  });
});
