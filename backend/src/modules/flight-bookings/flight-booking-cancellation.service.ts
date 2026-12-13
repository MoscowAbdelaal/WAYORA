import {
  ConflictException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import type {
  FlightCancellationHandler,
  FlightCancellationOutcome,
} from '../flights/flight-booking-integration';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { RefundBookingType, RefundReason } from '../payments/refund-status';
import { RefundService } from '../payments/refund.service';
import {
  FlightBookingCloseReason,
  FlightBookingStatus,
} from './flight-booking-status';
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
    private readonly inventory: FlightInventoryService,
    @Optional()
    @InjectModel(FlightBooking.name)
    private readonly bookings?: Model<FlightBooking>,
  ) {}

  async handleFlightCancelled(
    { flightId, cancelledAt }: { flightId: string; cancelledAt: Date },
    session: ClientSession,
  ): Promise<FlightCancellationOutcome> {
    const bookings = this.requireBookings();
    const flightObjectId = new Types.ObjectId(flightId);

    const affected = {
      $or: [{ flightId: flightObjectId }, { returnFlightId: flightObjectId }],
    };
    const confirmed = await bookings
      .find({ ...affected, status: FlightBookingStatus.Confirmed })
      .session(session);
    const pending = await bookings
      .find({ ...affected, status: FlightBookingStatus.PendingPayment })
      .session(session);

    if (confirmed.length > 0) {
      const result = await bookings.updateMany(
        {
          _id: { $in: confirmed.map((booking) => booking._id) },
          status: FlightBookingStatus.Confirmed,
        },
        {
          $set: {
            status: FlightBookingStatus.Cancelled,
            cancelledAt,
            closeReason: FlightBookingCloseReason.FlightCancelled,
          },
        },
        { session },
      );
      if (result.modifiedCount !== confirmed.length) throw concurrentChange();
    }
    if (pending.length > 0) {
      // Releasing a hold ends the Pending Payment booking; GEN-11 allows only Pending Payment -> Expired.
      const result = await bookings.updateMany(
        {
          _id: { $in: pending.map((booking) => booking._id) },
          status: FlightBookingStatus.PendingPayment,
        },
        {
          $set: {
            status: FlightBookingStatus.Expired,
            expiredAt: cancelledAt,
            closeReason: FlightBookingCloseReason.FlightCancelled,
          },
        },
        { session },
      );
      if (result.modifiedCount !== pending.length) throw concurrentChange();
    }

    // FlightCancellationService has already zeroed the cancelled flight's counters in this transaction.
    // A round-trip booking also owns seats on its other segment, which must be released here.
    for (const booking of [...confirmed, ...pending]) {
      const otherFlightId = booking.flightId.equals(flightObjectId)
        ? booking.returnFlightId
        : booking.flightId;
      const otherCabinId = booking.flightId.equals(flightObjectId)
        ? booking.returnCabinId
        : booking.cabinId;
      if (!otherFlightId || !otherCabinId) continue;
      if (booking.status === FlightBookingStatus.Confirmed) {
        await this.inventory.releaseBookedSeats(
          otherFlightId.toString(),
          otherCabinId.toString(),
          booking.seats,
          session,
        );
      } else {
        await this.inventory.releaseHeldSeats(
          otherFlightId.toString(),
          otherCabinId.toString(),
          booking.seats,
          session,
        );
      }
    }

    const cancelledBookings: FlightCancellationOutcome['cancelledBookings'] =
      [];
    for (const booking of confirmed) {
      const { refund } = await this.refunds.requestBookingRefundAmount(
        {
          bookingId: booking._id,
          bookingType: RefundBookingType.Flight,
          userId: booking.userId,
          amount: booking.totalAmount.value,
          currency: booking.totalAmount.currency,
          reason: RefundReason.FlightCancelledByAirline,
          operationId: `flight-cancelled-by-airline:${booking._id}`,
        },
        session,
      );
      cancelledBookings.push({
        bookingId: booking._id.toString(),
        userId: booking.userId.toString(),
        refundId: refund.id,
        refundAmount: {
          value: refund.amount.value,
          currency: refund.amount.currency,
        },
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
      throw new ServiceUnavailableException(
        'Flight bookings are unavailable because the database is not configured',
      );
    }
    return this.bookings;
  }
}

function concurrentChange(): ConflictException {
  return new ConflictException(
    'Bookings on this flight changed during cancellation; please retry',
  );
}
