import { ConflictException, NotFoundException } from '@nestjs/common';
import { FlightBookingChangeService } from './flight-booking-change.service';
import { UserRole } from '../auth/schemas/user.schema';
import { Types } from 'mongoose';
import { FlightBookingSegmentDirection } from '../flight-bookings/dto/select-seat.dto';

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

  it('changes the return segment without overwriting the outbound segment after Stripe confirms', async () => {
    const ids = Object.fromEntries(['booking', 'outbound', 'outboundCabin', 'return', 'returnCabin', 'replacement', 'replacementCabin', 'change', 'user'].map((key) => [key, new Types.ObjectId()]));
    const bookingRecord = { _id: ids.booking, userId: ids.user, status: 'Confirmed', flightId: ids.outbound, cabinId: ids.outboundCabin, returnFlightId: ids.return, returnCabinId: ids.returnCabin, seats: 2, totalAmount: { value: 20000, currency: 'EGP' } };
    const flight = (id: Types.ObjectId, departureAirport: string, arrivalAirport: string, cabinId: Types.ObjectId, price: number) => ({ _id: id, status: 'Scheduled', departureTime: new Date('2030-01-01T00:00:00Z'), departureAirport, arrivalAirport, cabins: [{ _id: cabinId, type: 'Economy', currency: 'EGP', price }] });
    const original = flight(ids.return, 'LHR', 'CAI', ids.returnCabin, 10000);
    const replacement = flight(ids.replacement, 'LHR', 'CAI', ids.replacementCabin, 12000);
    const flightsById = new Map([[String(ids.return), original], [String(ids.replacement), replacement]]);
    const changeRecord: Record<string, any> = { _id: ids.change, bookingId: ids.booking, userId: ids.user, originalFlightId: ids.return, originalCabinId: ids.returnCabin, replacementFlightId: ids.replacement, replacementCabinId: ids.replacementCabin, direction: FlightBookingSegmentDirection.Return, seats: 2, amountDifference: 4000, currency: 'EGP', status: 'Pending Payment', stripePaymentId: null, stripeCheckoutSessionId: null, idempotencyKey: 'return-change', appliedAt: null };
    const updateBooking = jest.fn((_filter: Record<string, unknown>, _update: { $set: Record<string, unknown> }) => ({ exec: async () => ({}) }));
    const findChange = jest.fn((filter: Record<string, unknown>) => filter.status
      ? { session: () => ({ exec: async () => changeRecord }) }
      : { exec: async () => null });
    const changesModel = {
      findOne: findChange,
      findById: jest.fn(() => ({ exec: async () => changeRecord })),
      create: jest.fn(async () => changeRecord),
      updateOne: jest.fn((_filter: Record<string, unknown>, update: { $set?: Record<string, unknown> }) => ({ exec: async () => { Object.assign(changeRecord, update.$set); } })),
    };
    const session = { withTransaction: async (run: () => Promise<void>) => run(), endSession: async () => undefined };
    const bookingsModel = {
      db: { startSession: async () => session },
      findOne: jest.fn((filter: Record<string, unknown>) => filter.status
        ? { session: () => ({ exec: async () => bookingRecord }) }
        : { lean: () => ({ exec: async () => bookingRecord }) }),
      updateOne: updateBooking,
    };
    const inventory = { reserveSeats: jest.fn(), confirmHeldSeats: jest.fn(), releaseBookedSeats: jest.fn() };
    const stripe = { client: { checkout: { sessions: { create: jest.fn(), retrieve: jest.fn(), expire: jest.fn() } }, paymentIntents: { create: jest.fn(async () => ({ id: 'pi_change', status: 'requires_payment_method', livemode: false, amount: 4000, currency: 'egp', client_secret: 'pi_change_secret', metadata: { wayora_change_id: String(ids.change) } })), retrieve: jest.fn() } } };
    const changeService = new FlightBookingChangeService(
      inventory as any,
      {} as any,
      { assertConfigured: jest.fn() } as any,
      stripe as any,
      bookingsModel as any,
      { findById: (id: Types.ObjectId) => ({ lean: () => ({ exec: async () => flightsById.get(String(id)) }) }) } as any,
      changesModel as any,
    );

    const pending = await changeService.request({ id: String(ids.user), role: UserRole.RegisteredUser } as any, String(ids.booking), String(ids.replacement), String(ids.replacementCabin), 'return-change', FlightBookingSegmentDirection.Return);
    expect(pending).toMatchObject({ status: 'Pending Payment', checkoutUrl: null, clientSecret: 'pi_change_secret' });
    await changeService.handleIntent({ id: 'pi_change', status: 'succeeded', amount_received: 4000, currency: 'egp', metadata: { wayora_change_id: String(ids.change) } } as any, 'payment_intent.succeeded');

    expect(changesModel.create).toHaveBeenCalledWith(expect.objectContaining({ direction: FlightBookingSegmentDirection.Return, originalFlightId: ids.return, originalCabinId: ids.returnCabin }));
    expect(inventory.releaseBookedSeats).toHaveBeenCalledWith(String(ids.return), String(ids.returnCabin), 2, session);
    expect(inventory.reserveSeats).toHaveBeenCalledWith(String(ids.replacement), String(ids.replacementCabin), 2, session);
    expect(updateBooking).toHaveBeenCalledWith(expect.objectContaining({ returnFlightId: ids.return, returnCabinId: ids.returnCabin }), { $set: { returnFlightId: ids.replacement, returnCabinId: ids.replacementCabin }, $inc: { 'totalAmount.value': 4000 } }, { session });
    expect(updateBooking.mock.calls[0][1].$set).not.toHaveProperty('flightId');
  });
});
