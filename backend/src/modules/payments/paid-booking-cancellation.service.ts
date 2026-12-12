import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, HydratedDocument, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import type { AccessActor } from '../authorization/resource-access.policy';
import {
  FlightBookingCloseReason,
  FlightBookingStatus,
} from '../flight-bookings/flight-booking-status';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { FlightCancellationPolicyService } from '../flights/flight-cancellation-policy.service';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { TripType } from '../flights/round-trip';
import { FlightSeatAssignment } from '../flights/schemas/flight-seat-assignment.schema';
import { assertHotelReservationTransition } from '../hotel-bookings/hotel-reservation-lifecycle';
import { HotelReservationStatus } from '../hotel-bookings/hotel-reservation-status';
import { HotelReservation } from '../hotel-bookings/schemas/hotel-reservation.schema';
import { evaluateHotelCancellationRefund } from '../hotels/hotel-cancellation-refund';
import { stayNights, utcCalendarDate } from '../hotels/hotel-stay-availability';
import { HotelRoom } from '../hotels/schemas/hotel-room.schema';
import { PolicyBookingType } from './dto/booking-policies.dto';
import type {
  BookingCancellationQuoteDto,
  BookingCancellationResultDto,
} from './dto/booking-cancellation.dto';
import { RefundBookingType, RefundReason } from './refund-status';
import { refundMinorUnits, RefundService } from './refund.service';
import { Payment, PaymentStatus } from './schemas/payment.schema';
import { PolicyAcceptance } from './schemas/policy-acceptance.schema';
import { NotificationCategory, NotificationType } from '../notifications/notification.constants';
import { NotificationService } from '../notifications/notification.service';

type OwnedBooking =
  | { type: PolicyBookingType.Flight; record: HydratedDocument<FlightBooking> }
  | {
      type: PolicyBookingType.Hotel;
      record: HydratedDocument<HotelReservation>;
    };

@Injectable()
export class PaidBookingCancellationService {
  private readonly logger = new Logger(PaidBookingCancellationService.name);
  constructor(
    private readonly currency: PlatformCurrencyService,
    private readonly refunds: RefundService,
    private readonly inventory: FlightInventoryService,
    private readonly flightPolicy: FlightCancellationPolicyService,
    @Optional()
    @InjectModel(FlightBooking.name)
    private readonly flights?: Model<FlightBooking>,
    @Optional()
    @InjectModel(FlightSeatAssignment.name)
    private readonly assignments?: Model<FlightSeatAssignment>,
    @Optional()
    @InjectModel(HotelReservation.name)
    private readonly hotels?: Model<HotelReservation>,
    @Optional()
    @InjectModel(HotelRoom.name)
    private readonly rooms?: Model<HotelRoom>,
    @Optional()
    @InjectModel(Payment.name)
    private readonly payments?: Model<Payment>,
    @Optional()
    @InjectModel(PolicyAcceptance.name)
    private readonly acceptances?: Model<PolicyAcceptance>,
    @Optional() private readonly notifications?: NotificationService,
  ) {}

  async quote(
    actor: AccessActor,
    type: PolicyBookingType,
    id: string,
  ): Promise<BookingCancellationQuoteDto> {
    const booking = await this.findOwned(actor, type, id);
    return this.calculate(booking, new Date());
  }

  async cancel(
    actor: AccessActor,
    type: PolicyBookingType,
    id: string,
  ): Promise<BookingCancellationResultDto> {
    const session = await requireModel(this.payments).db.startSession();
    let recipientId: string | undefined;
    let result: BookingCancellationResultDto;
    try {
      result = await session.withTransaction(async () => {
        const booking = await this.findOwned(actor, type, id, session);
        const { record } = booking;
        recipientId = String(record.userId);
        const refundType =
          type === PolicyBookingType.Flight
            ? RefundBookingType.Flight
            : RefundBookingType.Hotel;
        if (
          record.status === 'Cancelled' &&
          record.cancelledAt &&
          record.userCancellationRefundPercentage != null
        ) {
          return {
            ...refundQuote(
              record.totalAmount,
              record.userCancellationRefundPercentage,
            ),
            bookingId: String(record._id),
            status: 'Cancelled',
            cancelledAt: record.cancelledAt.toISOString(),
            refund: await this.refunds.findForBooking(
              record._id,
              refundType,
              session,
            ),
          };
        }

        const now = new Date();
        const quote = await this.calculate(booking, now, session);
        await this.releaseBooking(
          booking,
          now,
          quote.refundPercentage,
          session,
        );

        let refund: BookingCancellationResultDto['refund'] = null;
        if (quote.refundAmount.value > 0) {
          const saved = await this.refunds.requestRefund(
            {
              bookingId: record._id,
              bookingType: refundType,
              userId: record.userId,
              paidAmount: record.totalAmount,
              percentage: quote.refundPercentage,
              reason: RefundReason.UserCancellation,
            },
            session,
          );
          refund = {
            id: String(saved.refund._id),
            amount: quote.refundAmount,
            status: saved.refund.status,
          };
        }

        return {
          ...quote,
          bookingId: String(record._id),
          status: 'Cancelled',
          cancelledAt: now.toISOString(),
          refund,
        };
      });
    } finally {
      await session.endSession();
    }
    if (recipientId && this.notifications) {
      const label = type === PolicyBookingType.Flight ? 'flight booking' : 'hotel reservation';
      try {
        await this.notifications.createNotificationOnce(recipientId, {
          type: NotificationType.BookingCancellation,
          category: NotificationCategory.Booking,
          title: `${type === PolicyBookingType.Flight ? 'Flight booking' : 'Hotel reservation'} cancelled`,
          message: `Your ${label} was cancelled in accordance with its accepted cancellation policy. Check the booking details for its refund status.`,
          eventId: `user-cancellation:${type}:${result.bookingId}:${result.cancelledAt}`,
          bookingId: result.bookingId,
        });
      } catch {
        // Notification persistence must not make a completed cancellation look unsuccessful.
        this.logger.error(`Cancellation notification could not be persisted for ${type} booking ${result.bookingId}`);
      }
    }
    return result;
  }

  private async calculate(
    booking: OwnedBooking,
    now: Date,
    session?: ClientSession,
  ): Promise<BookingCancellationQuoteDto> {
    const { type, record } = booking;
    if (record.status !== 'Confirmed')
      throw new ConflictException('Only confirmed bookings can be cancelled');

    const payment = await requireModel(this.payments)
      .findOne({
        bookingId: record._id,
        bookingType: type,
        userId: record.userId,
        status: PaymentStatus.Succeeded,
        amount: record.totalAmount.value,
        currency: record.totalAmount.currency,
        stripePaymentId: { $type: 'string' },
      })
      .session(session ?? null)
      .select('acceptanceId amount currency')
      .lean()
      .exec();
    if (!payment)
      throw new ConflictException(
        'A matching verified payment is required to cancel this booking',
      );
    await this.currency.assertConfigured(payment.currency);
    const receipt = await requireModel(this.acceptances)
      .findOne({
        _id: payment.acceptanceId,
        bookingId: record._id,
        bookingType: type,
        userId: record.userId,
      })
      .session(session ?? null)
      .select('snapshot acceptedAt')
      .lean()
      .exec();
    if (!receipt || receipt.snapshot.bookingType !== type)
      throw new ConflictException(
        'The paid booking has no matching accepted cancellation policy',
      );

    if (
      type === PolicyBookingType.Flight &&
      receipt.snapshot.bookingType === PolicyBookingType.Flight
    ) {
      const flightId = String(record.flightId);
      const outbound = receipt.snapshot.segments.find(
        (segment) =>
          segment.direction === 'outbound' &&
          segment.baggagePolicy.flightId === flightId,
      );
      if (!outbound)
        throw new ConflictException(
          'The payment does not include the outbound flight policy',
        );
      const { airlineId, version, tiers } = outbound.cancellationPolicy;
      const result = await this.flightPolicy.evaluateForFlight(
        flightId,
        {
          airlineId,
          version,
          tiers,
          capturedAt: receipt.acceptedAt,
        },
        now,
        session,
      );
      if (!result.beforeDeparture)
        throw new ConflictException(
          'A flight booking cannot be cancelled after departure',
        );
      return refundQuote(record.totalAmount, result.refundPercentage);
    }

    if (
      type === PolicyBookingType.Hotel &&
      receipt.snapshot.bookingType === PolicyBookingType.Hotel
    ) {
      if (receipt.snapshot.hotelId !== String(record.hotelId))
        throw new ConflictException(
          'The payment does not include this hotel policy',
        );
      const daysRemaining = stayNights(utcCalendarDate(now), record.checkIn);
      if (!Number.isFinite(daysRemaining) || daysRemaining <= 0) {
        throw new ConflictException(
          'The reservation can only be cancelled before its check-in date',
        );
      }
      const result = evaluateHotelCancellationRefund(
        receipt.snapshot.policies.cancellationPolicy.tiers,
        daysRemaining,
      );
      return refundQuote(record.totalAmount, result.refundPercentage);
    }

    throw new ConflictException(
      'The paid booking has no matching accepted cancellation policy',
    );
  }

  private async releaseBooking(
    booking: OwnedBooking,
    cancelledAt: Date,
    percentage: number,
    session: ClientSession,
  ): Promise<void> {
    const cancellation = {
      cancelledAt,
      userCancellationRefundPercentage: percentage,
    };
    if (booking.type === PolicyBookingType.Flight) {
      const record = booking.record;
      if (
        (record.tripType === TripType.RoundTrip && !record.returnFlightId) ||
        Boolean(record.returnFlightId) !== Boolean(record.returnCabinId)
      ) {
        throw new ConflictException('A booked flight segment is missing');
      }
      const result = await requireModel(this.flights)
        .updateOne(
          { _id: record._id, status: FlightBookingStatus.Confirmed },
          {
            $set: {
              ...cancellation,
              status: FlightBookingStatus.Cancelled,
              closeReason: FlightBookingCloseReason.UserCancelled,
            },
          },
          { session },
        )
        .exec();
      if (result.modifiedCount !== 1)
        throw new ConflictException(
          'The booking status changed during cancellation',
        );
      await this.inventory.releaseBookedSeats(
        String(record.flightId),
        String(record.cabinId),
        record.seats,
        session,
      );
      if (record.returnFlightId && record.returnCabinId) {
        await this.inventory.releaseBookedSeats(
          String(record.returnFlightId),
          String(record.returnCabinId),
          record.seats,
          session,
        );
      }
      await requireModel(this.assignments)
        .deleteMany({ bookingId: record._id }, { session })
        .exec();
      return;
    }

    const record = booking.record;
    assertHotelReservationTransition(record.status, HotelReservationStatus.Cancelled);
    const result = await requireModel(this.hotels)
      .updateOne(
        { _id: record._id, status: HotelReservationStatus.Confirmed },
        { $set: { ...cancellation, status: HotelReservationStatus.Cancelled } },
        { session },
      )
      .exec();
    if (result.modifiedCount !== 1)
      throw new ConflictException(
        'The reservation status changed during cancellation',
      );
    const roomIds = record.rooms.map((room) => room.roomId);
    const released = await requireModel(this.rooms)
      .updateMany(
        {
          _id: { $in: roomIds },
          hotelId: record.hotelId,
          heldStays: {
            $elemMatch: { reservationId: record._id, holdExpiresAt: null },
          },
        },
        { $pull: { heldStays: { reservationId: record._id } } },
        { session },
      )
      .exec();
    if (!roomIds.length || released.modifiedCount !== roomIds.length)
      throw new ConflictException('The booked room inventory has changed');
  }

  private async findOwned(
    actor: AccessActor,
    type: PolicyBookingType,
    id: string,
    session?: ClientSession,
  ): Promise<OwnedBooking> {
    if (!Types.ObjectId.isValid(id))
      throw new NotFoundException('Booking not found');
    const filter = {
      _id: new Types.ObjectId(id),
      userId: new Types.ObjectId(actor.id),
    };
    if (type === PolicyBookingType.Flight) {
      const record = await requireModel(this.flights)
        .findOne(filter)
        .session(session ?? null)
        .exec();
      if (!record) throw new NotFoundException('Booking not found');
      return { type, record };
    }
    const record = await requireModel(this.hotels)
      .findOne(filter)
      .session(session ?? null)
      .exec();
    if (!record) throw new NotFoundException('Booking not found');
    return { type, record };
  }
}

function requireModel<T>(model: Model<T> | undefined): Model<T> {
  if (!model)
    throw new ServiceUnavailableException(
      'Booking cancellation storage is unavailable',
    );
  return model;
}

function refundQuote(
  paid: { value: number; currency: string },
  refundPercentage: number,
): BookingCancellationQuoteDto {
  return {
    refundPercentage,
    refundAmount: {
      value: refundMinorUnits(paid.value, refundPercentage),
      currency: paid.currency,
    },
  };
}
