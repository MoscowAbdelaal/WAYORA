import { ConflictException, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import type { FlightCancellationHandler, FlightCancellationOutcome } from '../flights/flight-booking-integration';
import { RefundBookingType, RefundReason } from '../payments/refund-status';
import { RefundService } from '../payments/refund.service';
import { FlightBookingCloseReason, FlightBookingStatus } from './flight-booking-status';
import { FlightBooking } from './schemas/flight-booking.schema';

/**
 * Booking-side handling of an airline flight cancellation (FLT-06), using the GEN-11 transitions
 * Confirmed -> Cancelled and Pending Payment -> Expired. Runs inside the flight-cancellation
 * transaction; every read and write uses the caller's session, so it commits or rolls back together
 * with the flight status change. MINIMAL VERSION for FLT-06; owned by the flight-booking module.
 */
@Injectable()
export class FlightBookingCancellationService implements FlightCancellationHandler {
  constructor(
    private readonly refunds: RefundService,
    @Optional() @InjectModel(FlightBooking.name) private readonly bookings?: Model<FlightBooking>,
  ) {}

  async handleFlightCancelled(
    { flightId, cancelledAt }: { flightId: string; cancelledAt: Date },
    session: ClientSession,
  ): Promise<FlightCancellationOutcome> {
    const bookings = this.requireBookings();
    const flightObjectId = new Types.ObjectId(flightId);

    const confirmed = await bookings.find({ flightId: flightObjectId, status: FlightBookingStatus.Confirmed }).session(session);
    const pending = await bookings.find({ flightId: flightObjectId, status: FlightBookingStatus.PendingPayment }).session(session);

    if (confirmed.length > 0) {
      const result = await bookings.updateMany(
        { _id: { $in: confirmed.map((booking) => booking._id) }, status: FlightBookingStatus.Confirmed },
        { $set: { status: FlightBookingStatus.Cancelled, cancelledAt, closeReason: FlightBookingCloseReason.FlightCancelled } },
        { session },
      );
      if (result.modifiedCount !== confirmed.length) throw concurrentChange();
    }
    if (pending.length > 0) {
      // Releasing a hold ends the Pending Payment booking; GEN-11 allows only Pending Payment -> Expired.
      const result = await bookings.updateMany(
        { _id: { $in: pending.map((booking) => booking._id) }, status: FlightBookingStatus.PendingPayment },
        { $set: { status: FlightBookingStatus.Expired, expiredAt: cancelledAt, closeReason: FlightBookingCloseReason.FlightCancelled } },
        { session },
      );
      if (result.modifiedCount !== pending.length) throw concurrentChange();
    }

    const cancelledBookings: FlightCancellationOutcome['cancelledBookings'] = [];
    for (const booking of confirmed) {
      const { refund } = await this.refunds.requestRefund(
        {
          bookingId: booking._id,
          bookingType: RefundBookingType.Flight,
          userId: booking.userId,
          paidAmount: { value: booking.totalAmount.value, currency: booking.totalAmount.currency },
          percentage: 100,
          reason: RefundReason.FlightCancelledByAirline,
        },
        session,
      );
      cancelledBookings.push({
        bookingId: booking._id.toString(),
        userId: booking.userId.toString(),
        refundId: refund._id.toString(),
        refundAmount: { value: refund.amount.value, currency: refund.amount.currency },
      });
    }

    return {
      cancelledBookings,
      releasedBookings: pending.map((booking) => ({
        bookingId: booking._id.toString(),
        userId: booking.userId.toString(),
        seats: booking.seats,
      })),
    };
  }

  private requireBookings(): Model<FlightBooking> {
    if (!this.bookings) {
      throw new ServiceUnavailableException('Flight bookings are unavailable because the database is not configured');
    }
    return this.bookings;
  }
}

function concurrentChange(): ConflictException {
  return new ConflictException('Bookings on this flight changed during cancellation; please retry');
}
