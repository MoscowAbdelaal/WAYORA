import { Types } from 'mongoose';
import { FlightBookingCompletionService } from './flight-booking-completion.service';
import { FlightBookingStatus } from './flight-booking-status';

function query<T>(value: T) {
  const chain = {
    select: () => chain,
    sort: () => chain,
    limit: () => chain,
    lean: () => chain,
    exec: async () => value,
  };
  return chain;
}

describe('FlightBookingCompletionService (GEN-11)', () => {
  const now = new Date('2040-01-02T00:00:00.000Z');
  const bookingId = new Types.ObjectId();
  const outboundId = new Types.ObjectId();
  const returnId = new Types.ObjectId();

  function setup(booking: any, segments: any[]) {
    let updates = 0;
    const bookings = {
      findOne: () => query(booking),
      find: () => query([booking]),
      updateOne: (filter: any) => {
        if (booking.status !== filter.status) return { exec: async () => ({ modifiedCount: 0 }) };
        booking.status = FlightBookingStatus.Completed;
        updates += 1;
        return { exec: async () => ({ modifiedCount: 1 }) };
      },
    };
    const flights = { find: () => query(segments) };
    const service = new FlightBookingCompletionService(bookings as any, flights as any, { now: () => now });
    return { service, booking, get updates() { return updates; } };
  }

  it('completes a one-way booking after its arrival', async () => {
    const state = setup(
      { _id: bookingId, status: FlightBookingStatus.Confirmed, flightId: outboundId, returnFlightId: null },
      [{ _id: outboundId, arrivalTime: new Date('2040-01-01T23:00:00.000Z') }],
    );
    await expect(state.service.completeBooking(bookingId)).resolves.toBe(true);
    expect(state.booking.status).toBe(FlightBookingStatus.Completed);
    expect(state.updates).toBe(1);
  });

  it('waits for the latest segment of a round trip', async () => {
    const state = setup(
      { _id: bookingId, status: FlightBookingStatus.Confirmed, flightId: outboundId, returnFlightId: returnId },
      [
        { _id: outboundId, arrivalTime: new Date('2040-01-01T23:00:00.000Z') },
        { _id: returnId, arrivalTime: new Date('2040-01-03T23:00:00.000Z') },
      ],
    );
    await expect(state.service.completeBooking(bookingId)).resolves.toBe(false);
    expect(state.booking.status).toBe(FlightBookingStatus.Confirmed);
  });

  it('does not rewrite terminal or future bookings', async () => {
    const state = setup(
      { _id: bookingId, status: FlightBookingStatus.Expired, flightId: outboundId, returnFlightId: null },
      [{ _id: outboundId, arrivalTime: new Date('2039-01-01T23:00:00.000Z') }],
    );
    await expect(state.service.completeBooking(bookingId)).resolves.toBe(false);
    expect(state.updates).toBe(0);
  });
});
