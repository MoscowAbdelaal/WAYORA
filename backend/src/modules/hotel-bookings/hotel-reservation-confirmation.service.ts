import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, HydratedDocument, Model, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import {
  HOTEL_SEARCH_CLOCK,
  type HotelSearchClock,
} from '../hotels/hotel-search.service';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { HotelRoom } from '../hotels/schemas/hotel-room.schema';
import {
  NotificationCategory,
  NotificationType,
} from '../notifications/notification.constants';
import { NotificationService } from '../notifications/notification.service';
import { PolicyBookingType } from '../payments/dto/booking-policies.dto';
import { PolicyAcceptance } from '../payments/schemas/policy-acceptance.schema';
import { HotelReservationResponseDto } from './dto/hotel-reservation-response.dto';
import { assertHotelReservationTransition } from './hotel-reservation-lifecycle';
import { HotelReservationStatus } from './hotel-reservation-status';
import { toHotelReservationResponse } from './hotel-reservation.service';
import { HotelReservation } from './schemas/hotel-reservation.schema';

/** PAY-01 sets this only after it has verified the payment itself. */
export type HotelPaymentOutcome = 'succeeded' | 'failed' | 'unverified';

/**
 * A payment result that PAY-01 has already verified.
 * The hotel module does not call Stripe and does not trust a client-supplied outcome.
 */
export interface VerifiedHotelPayment {
  reservationId: string;
  /** Stable payment id. Webhook retries for the same payment send the same id. */
  paymentId: string;
  outcome: HotelPaymentOutcome;
}

/**
 * Confirms one hotel reservation after PAY-01 reports a verified successful payment (HTL-17).
 * The booking reference created with the hold is kept. Every room stays on that reservation.
 */
@Injectable()
export class HotelReservationConfirmationService {
  private readonly logger = new Logger(
    HotelReservationConfirmationService.name,
  );

  constructor(
    @Optional()
    @InjectModel(HotelReservation.name)
    private readonly reservations?: Model<HotelReservation>,
    @Optional()
    @InjectModel(HotelRoom.name)
    private readonly rooms?: Model<HotelRoom>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional()
    @InjectModel(PolicyAcceptance.name)
    private readonly acceptances?: Model<PolicyAcceptance>,
    @Optional() private readonly notifications?: NotificationService,
    @Optional()
    @Inject(HOTEL_SEARCH_CLOCK)
    private readonly clock?: HotelSearchClock,
  ) {}

  async confirmVerifiedPayment(
    payment: VerifiedHotelPayment,
  ): Promise<HotelReservationResponseDto> {
    assertPayment(payment);
    const reservation = await this.requireReservations()
      .findById(payment.reservationId)
      .exec();
    if (!reservation) throw new NotFoundException('Reservation not found');
    if (payment.outcome !== 'succeeded') {
      throw new ConflictException(
        payment.outcome === 'failed'
          ? 'A failed payment cannot confirm the reservation'
          : 'An unverified payment cannot confirm the reservation',
      );
    }
    const confirmed =
      reservation.status === HotelReservationStatus.Confirmed
        ? reservation
        : await this.confirm(reservation, payment.paymentId);
    await this.notifyOnce(confirmed);
    return toHotelReservationResponse(confirmed);
  }

  private async confirm(
    reservation: HotelReservationDocument,
    paymentId: string,
  ): Promise<HotelReservationDocument> {
    const session = await this.requireReservations().db.startSession();
    try {
      return await session.withTransaction(() =>
        this.confirmInTransaction(reservation._id, paymentId, session),
      );
    } finally {
      await session.endSession();
    }
  }

  /** PAY-01 uses its own transaction so payment status and inventory commit together. */
  async confirmInTransaction(
    reservationId: Types.ObjectId,
    paymentId: string,
    session: ClientSession,
    expected?: {
      userId: Types.ObjectId;
      amount: number;
      currency: string;
      acceptanceId: Types.ObjectId;
    },
  ): Promise<HotelReservationDocument> {
    const reservations = this.requireReservations();
    const reservation = await reservations
      .findById(reservationId)
      .session(session)
      .exec();
    if (!reservation) throw new NotFoundException('Reservation not found');
    if (
      expected &&
      (!reservation.userId.equals(expected.userId) ||
        reservation.totalAmount.value !== expected.amount ||
        reservation.totalAmount.currency !== expected.currency)
    )
      throw new ConflictException('Payment does not match the reservation');
    if (
      reservation.status === HotelReservationStatus.Confirmed &&
      (!expected || reservation.paymentId === paymentId)
    )
      return reservation;
    if (reservation.status === HotelReservationStatus.Confirmed) {
      throw new ConflictException(
        'A reservation that is Confirmed cannot be confirmed',
      );
    }
    assertHotelReservationTransition(
      reservation.status,
      HotelReservationStatus.Confirmed,
    );
    if (reservation.holdExpiresAt <= this.now()) {
      throw new ConflictException('The payment hold has expired');
    }
    await this.assertPoliciesAccepted(
      reservation,
      session,
      expected?.acceptanceId,
    );
    const now = this.now();
    const updated = await reservations.findOneAndUpdate(
      {
        _id: reservationId,
        status: HotelReservationStatus.PendingPayment,
        holdExpiresAt: { $gt: now },
      },
      {
        $set: {
          status: HotelReservationStatus.Confirmed,
          confirmedAt: now,
          paymentId,
        },
      },
      { session, returnDocument: 'after' },
    );
    if (!updated) throw new ConflictException('The payment hold has expired');
    const claimed = await this.requireRooms()
      .updateMany(
        {
          _id: { $in: updated.rooms.map((room) => room.roomId) },
          hotelId: updated.hotelId,
          status: ProviderStatus.Active,
          heldStays: {
            $elemMatch: {
              reservationId,
              startDate: updated.checkIn,
              endDate: updated.checkOut,
              holdExpiresAt: { $gt: now },
            },
          },
        },
        { $set: { 'heldStays.$[stay].holdExpiresAt': null } },
        { arrayFilters: [{ 'stay.reservationId': reservationId }], session },
      )
      .exec();
    if (
      !updated.rooms.length ||
      claimed.matchedCount !== updated.rooms.length
    ) {
      throw new ConflictException(
        'A selected room is no longer available for the entire stay',
      );
    }
    return updated;
  }

  async notifyVerifiedPayment(
    reservationId: Types.ObjectId,
    paymentId: string,
  ): Promise<void> {
    const reservation = await this.requireReservations()
      .findOne({
        _id: reservationId,
        paymentId,
        status: HotelReservationStatus.Confirmed,
      })
      .exec();
    if (reservation) await this.notifyOnce(reservation);
  }

  private async assertPoliciesAccepted(
    reservation: HotelReservationDocument,
    session: ClientSession,
    acceptanceId?: Types.ObjectId,
  ): Promise<void> {
    if (!this.acceptances) {
      throw new ServiceUnavailableException(
        'Hotel reservations are unavailable because the database is not configured',
      );
    }
    const accepted = await this.acceptances
      .exists({
        bookingType: PolicyBookingType.Hotel,
        bookingId: reservation._id,
        userId: reservation.userId,
        ...(acceptanceId ? { _id: acceptanceId } : {}),
      })
      .session(session)
      .exec();
    if (!accepted)
      throw new ConflictException(
        'Accept the provider policies before the reservation can be confirmed',
      );
  }

  /** Sends one GEN-01 confirmation. A retry sends it only when the previous attempt did not finish. */
  private async notifyOnce(
    reservation: HotelReservationDocument,
  ): Promise<void> {
    const claimed = await this.requireReservations()
      .updateOne(
        {
          _id: reservation._id,
          status: HotelReservationStatus.Confirmed,
          confirmationNotifiedAt: null,
        },
        { $set: { confirmationNotifiedAt: this.now() } },
      )
      .exec();
    if (claimed.modifiedCount !== 1) return;
    try {
      if (!this.notifications)
        throw new ServiceUnavailableException(
          'Notifications are unavailable because the database is not configured',
        );
      const hotel = await this.hotels
        ?.findById(reservation.hotelId)
        .select('name')
        .lean()
        .exec();
      const roomNames = reservation.rooms.map((room) => room.name).join(', ');
      await this.notifications.createNotification(
        reservation.userId.toString(),
        {
          type: NotificationType.BookingConfirmation,
          category: NotificationCategory.Booking,
          title: `Reservation ${reservation.bookingReference} confirmed`,
          message:
            `Reservation ${reservation.bookingReference} at ${hotel?.name ?? 'the hotel'} is confirmed. ` +
            `Check-in ${reservation.checkIn}, check-out ${reservation.checkOut}. ` +
            `Rooms: ${roomNames}. Total ${reservation.totalAmount.value} ${reservation.totalAmount.currency}.`,
          bookingId: reservation._id.toString(),
        },
      );
    } catch (error) {
      await this.requireReservations()
        .updateOne(
          { _id: reservation._id },
          { $set: { confirmationNotifiedAt: null } },
        )
        .exec();
      this.logger.error(
        `Could not notify the owner of hotel reservation ${reservation._id.toString()}`,
      );
      throw error instanceof ServiceUnavailableException
        ? error
        : new ServiceUnavailableException(
            'The reservation is confirmed, but the notification could not be sent',
          );
    }
  }

  private now(): Date {
    return (this.clock ?? (() => new Date()))();
  }

  private requireReservations(): Model<HotelReservation> {
    if (!this.reservations) {
      throw new ServiceUnavailableException(
        'Hotel reservations are unavailable because the database is not configured',
      );
    }
    return this.reservations;
  }

  private requireRooms(): Model<HotelRoom> {
    if (!this.rooms) {
      throw new ServiceUnavailableException(
        'Hotel reservations are unavailable because the database is not configured',
      );
    }
    return this.rooms;
  }
}

type HotelReservationDocument = HydratedDocument<HotelReservation>;

function assertPayment(payment: VerifiedHotelPayment): void {
  if (!Types.ObjectId.isValid(payment.reservationId))
    throw new NotFoundException('Reservation not found');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(payment.paymentId ?? '')) {
    throw new ConflictException('The verified payment id is not valid');
  }
  if (
    payment.outcome !== 'succeeded' &&
    payment.outcome !== 'failed' &&
    payment.outcome !== 'unverified'
  ) {
    throw new ConflictException(
      'An unverified payment cannot confirm the reservation',
    );
  }
}
