import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, HydratedDocument, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import type { AccessActor, ProviderModeratorActor } from '../authorization/resource-access.policy';
import {
  FlightBookingCloseReason,
  FlightBookingStatus,
} from '../flight-bookings/flight-booking-status';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { FlightCancellationPolicyService } from '../flights/flight-cancellation-policy.service';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { TripType } from '../flights/round-trip';
import { FlightSeatAssignment } from '../flights/schemas/flight-seat-assignment.schema';
import { UserRole } from '../auth/schemas/user.schema';
import { assertHotelReservationTransition } from '../hotel-bookings/hotel-reservation-lifecycle';
import { HotelReservationStatus } from '../hotel-bookings/hotel-reservation-status';
import { HotelReservation, HotelReservationCancellationInitiator } from '../hotel-bookings/schemas/hotel-reservation.schema';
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
import { FlightBookingChange, FlightBookingChangeStatus } from './schemas/flight-booking-change.schema';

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
    @Optional() @InjectModel(FlightBookingChange.name)
    private readonly flightChanges?: Model<FlightBookingChange>,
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
    let shouldNotify = true;
    try {
      result = await session.withTransaction(async () => {
        const booking = await this.findOwned(actor, type, id, session);
        const { record } = booking;
        recipientId = String(record.userId);
        const refundType =
          type === PolicyBookingType.Flight
            ? RefundBookingType.Flight
            : RefundBookingType.Hotel;
        if (record.status === 'Cancelled' && record.cancelledAt) {
          if (
            booking.type === PolicyBookingType.Hotel &&
            booking.record.cancellationInitiator === HotelReservationCancellationInitiator.Provider
          ) {
            shouldNotify = false;
            return {
              ...refundQuote(booking.record.totalAmount, 100),
              bookingId: String(record._id),
              status: 'Cancelled',
              cancelledAt: record.cancelledAt.toISOString(),
              refund: await this.refunds.findForBooking(record._id, refundType, session),
            };
          }
          const refundPercentage = booking.type === PolicyBookingType.Hotel
            ? booking.record.cancellationRefundPercentage ?? booking.record.userCancellationRefundPercentage
            : booking.record.userCancellationRefundPercentage;
          if (refundPercentage != null) {
            return {
              ...refundQuote(record.totalAmount, refundPercentage),
              bookingId: String(record._id),
              status: 'Cancelled',
              cancelledAt: record.cancelledAt.toISOString(),
              refund: await this.refunds.findForBooking(record._id, refundType, session),
            };
          }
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
          const saved = booking.type === PolicyBookingType.Flight
            ? await this.refunds.requestBookingRefundAmount({
                bookingId: record._id,
                bookingType: RefundBookingType.Flight,
                userId: record.userId,
                amount: quote.refundAmount.value,
                currency: quote.refundAmount.currency,
                reason: RefundReason.UserCancellation,
                operationId: `flight-cancellation:${record._id}`,
              }, session)
            : await this.refunds.requestRefund({
                bookingId: record._id,
                bookingType: refundType,
                userId: record.userId,
                paidAmount: record.totalAmount,
                percentage: quote.refundPercentage,
                reason: RefundReason.UserCancellation,
              }, session);
          refund = {
            id: saved.refund.id,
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
    if (shouldNotify && recipientId && this.notifications) {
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

  async cancelHotelByProvider(
    actor: ProviderModeratorActor,
    id: string,
  ): Promise<BookingCancellationResultDto> {
    if (actor.role !== UserRole.HotelModerator) {
      throw new ForbiddenException('Hotel moderator access is required');
    }
    if (
      !Types.ObjectId.isValid(id) ||
      !Types.ObjectId.isValid(actor.assignedProviderId ?? '')
    ) {
      throw new NotFoundException('Reservation not found');
    }
    const hotelId = new Types.ObjectId(actor.assignedProviderId);
    const session = await requireModel(this.payments).db.startSession();
    let result: BookingCancellationResultDto;
    let recipientId = '';
    try {
      result = await session.withTransaction(async () => {
        const record = await requireModel(this.hotels)
          .findOne({ _id: new Types.ObjectId(id), hotelId })
          .session(session)
          .exec();
        if (!record) throw new NotFoundException('Reservation not found');

        if (
          record.status === HotelReservationStatus.Cancelled &&
          record.cancelledAt &&
          record.cancellationInitiator === HotelReservationCancellationInitiator.Provider
        ) {
          const refund = await this.refunds.findForBooking(
            record._id,
            RefundBookingType.Hotel,
            session,
          );
          if (!refund) {
            throw new ServiceUnavailableException('The reservation refund record is unavailable');
          }
          recipientId = String(record.userId);
          return {
            ...refundQuote(record.totalAmount, 100),
            bookingId: String(record._id),
            status: 'Cancelled',
            cancelledAt: record.cancelledAt.toISOString(),
            refund,
          };
        }
        if (record.status !== HotelReservationStatus.Confirmed) {
          throw new ConflictException('Only confirmed reservations can be cancelled by the hotel');
        }
        assertHotelReservationTransition(record.status, HotelReservationStatus.Cancelled);

        const payment = await requireModel(this.payments)
          .findOne({
            bookingId: record._id,
            bookingType: PolicyBookingType.Hotel,
            userId: record.userId,
            status: PaymentStatus.Succeeded,
            amount: record.totalAmount.value,
            currency: record.totalAmount.currency,
            stripePaymentId: { $type: 'string' },
          })
          .session(session)
          .select('_id currency')
          .lean()
          .exec();
        if (!payment) {
          throw new ConflictException('A matching verified payment is required to cancel this reservation');
        }
        await this.currency.assertConfigured(payment.currency);

        const now = new Date();
        const updated = await requireModel(this.hotels)
          .updateOne(
            {
              _id: record._id,
              hotelId,
              status: HotelReservationStatus.Confirmed,
            },
            {
              $set: {
                status: HotelReservationStatus.Cancelled,
                cancelledAt: now,
                cancellationRefundPercentage: 100,
                cancellationInitiator: HotelReservationCancellationInitiator.Provider,
              },
            },
            { session },
          )
          .exec();
        if (updated.modifiedCount !== 1) {
          throw new ConflictException('The reservation status changed during cancellation');
        }

        const roomIds = record.rooms.map((room) => room.roomId);
        const released = await requireModel(this.rooms)
          .updateMany(
            {
              _id: { $in: roomIds },
              hotelId,
              heldStays: {
                $elemMatch: { reservationId: record._id, holdExpiresAt: null },
              },
            },
            { $pull: { heldStays: { reservationId: record._id } } },
            { session },
          )
          .exec();
        if (!roomIds.length || released.modifiedCount !== roomIds.length) {
          throw new ConflictException('The booked room inventory has changed');
        }

        const refundQuoteResult = refundQuote(record.totalAmount, 100);
        const saved = await this.refunds.requestRefund(
          {
            bookingId: record._id,
            bookingType: RefundBookingType.Hotel,
            userId: record.userId,
            paidAmount: record.totalAmount,
            percentage: 100,
            reason: RefundReason.HotelCancelledByProvider,
          },
          session,
        );
        recipientId = String(record.userId);
        return {
          ...refundQuoteResult,
          bookingId: String(record._id),
          status: 'Cancelled',
          cancelledAt: now.toISOString(),
          refund: {
            id: String(saved.refund._id),
            amount: refundQuoteResult.refundAmount,
            status: saved.refund.status,
          },
        };
      });
    } finally {
      await session.endSession();
    }
    try {
      await this.notifications?.createNotificationOnce(recipientId, {
        type: NotificationType.BookingCancellation,
        category: NotificationCategory.Booking,
        title: 'Hotel reservation cancelled',
        message: 'The hotel cancelled this reservation. A full refund has been requested; check the booking details for its status.',
        eventId: `provider-cancellation:hotel:${result.bookingId}`,
        bookingId: result.bookingId,
      });
    } catch {
      this.logger.error(
        `Provider cancellation notification could not be persisted for hotel reservation ${result.bookingId}`,
      );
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

    const paymentFilter: Record<string, unknown> = {
        bookingId: record._id,
        bookingType: type,
        userId: record.userId,
        status: PaymentStatus.Succeeded,
        currency: record.totalAmount.currency,
        stripePaymentId: { $type: 'string' },
      };
    if (type === PolicyBookingType.Hotel) paymentFilter.amount = record.totalAmount.value;
    const payment = await requireModel(this.payments)
      .findOne(paymentFilter)
      .session(session ?? null)
      .select('acceptanceId amount currency')
      .lean()
      .exec();
    if (!payment)
      throw new ConflictException(
        'A matching verified payment is required to cancel this booking',
      );
    if (type === PolicyBookingType.Flight) {
      const appliedChanges = await this.flightChanges?.find({
        bookingId: record._id,
        userId: record.userId,
        status: FlightBookingChangeStatus.Applied,
        currency: record.totalAmount.currency,
      }).session(session ?? null).select('amountDifference').lean().exec();
      const currentPaidAmount = payment.amount + (appliedChanges ?? []).reduce((total, change) => total + change.amountDifference, 0);
      if (!Number.isSafeInteger(currentPaidAmount) || currentPaidAmount !== record.totalAmount.value) {
        throw new ConflictException('The paid amount no longer matches the confirmed flight booking');
      }
    }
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
      // FLT-27 can replace a confirmed booking's flight after its original policy receipt
      // was accepted. Keep those accepted refund terms, but evaluate them against the
      // current outbound flight's departure date.
      const outbound = receipt.snapshot.segments.find(
        (segment) => segment.direction === 'outbound',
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
        { allowPriorFlightPolicy: outbound.baggagePolicy.flightId !== flightId },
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
        {
          $set: {
            ...cancellation,
            status: HotelReservationStatus.Cancelled,
            cancellationRefundPercentage: percentage,
            cancellationInitiator: HotelReservationCancellationInitiator.User,
          },
        },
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
