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
import { HydratedDocument, Model, Types } from 'mongoose';
import { HOTEL_SEARCH_CLOCK, type HotelSearchClock } from '../hotels/hotel-search.service';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { HotelRoom } from '../hotels/schemas/hotel-room.schema';
import { NotificationCategory, NotificationType } from '../notifications/notification.constants';
import { NotificationService } from '../notifications/notification.service';
import { PolicyBookingType } from '../payments/dto/booking-policies.dto';
import { PolicyAcceptance } from '../payments/schemas/policy-acceptance.schema';
import { HotelReservationResponseDto } from './dto/hotel-reservation-response.dto';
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
  private readonly logger = new Logger(HotelReservationConfirmationService.name);

  constructor(
    @Optional() @InjectModel(HotelReservation.name) private readonly reservations?: Model<HotelReservation>,
    @Optional() @InjectModel(HotelRoom.name) private readonly rooms?: Model<HotelRoom>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @InjectModel(PolicyAcceptance.name) private readonly acceptances?: Model<PolicyAcceptance>,
    @Optional() private readonly notifications?: NotificationService,
    @Optional() @Inject(HOTEL_SEARCH_CLOCK) private readonly clock?: HotelSearchClock,
  ) {}

  async confirmVerifiedPayment(payment: VerifiedHotelPayment): Promise<HotelReservationResponseDto> {
    assertPayment(payment);
    const reservation = await this.requireReservations().findById(payment.reservationId).exec();
    if (!reservation) throw new NotFoundException('Reservation not found');
    if (payment.outcome !== 'succeeded') {
      throw new ConflictException(
        payment.outcome === 'failed'
          ? 'A failed payment cannot confirm the reservation'
          : 'An unverified payment cannot confirm the reservation',
      );
    }
    const confirmed = reservation.status === HotelReservationStatus.Confirmed
      ? reservation
      : await this.confirm(reservation, payment.paymentId);
    await this.notifyOnce(confirmed);
    return toHotelReservationResponse(confirmed);
  }

  private async confirm(reservation: HotelReservationDocument, paymentId: string): Promise<HotelReservationDocument> {
    if (reservation.status !== HotelReservationStatus.PendingPayment) {
      throw new ConflictException(`A reservation that is ${reservation.status} cannot be confirmed`);
    }
    if (reservation.holdExpiresAt <= this.now()) {
      throw new ConflictException('The payment hold has expired');
    }
    await this.assertPoliciesAccepted(reservation);
    const reservations = this.requireReservations();
    const session = await reservations.db.startSession();
    let confirmed: HotelReservationDocument | undefined;
    try {
      await session.withTransaction(async () => {
        confirmed = undefined;
        const now = this.now();
        const updated = await reservations.findOneAndUpdate(
          {
            _id: reservation._id,
            status: HotelReservationStatus.PendingPayment,
            holdExpiresAt: { $gt: now },
          },
          { $set: { status: HotelReservationStatus.Confirmed, confirmedAt: now, paymentId } },
          { session, returnDocument: 'after' },
        );
        if (!updated) {
          const current = await reservations.findById(reservation._id).session(session).exec();
          if (current?.status === HotelReservationStatus.Confirmed) {
            confirmed = current;
            return;
          }
          throw new ConflictException('The payment hold has expired');
        }
        const claimed = await this.requireRooms().updateMany(
          { _id: { $in: updated.rooms.map((room) => room.roomId) }, 'heldStays.reservationId': updated._id },
          { $set: { 'heldStays.$[stay].holdExpiresAt': null } },
          { arrayFilters: [{ 'stay.reservationId': updated._id }], session },
        ).exec();
        if (claimed.matchedCount !== updated.rooms.length) {
          throw new ConflictException('A selected room is no longer available for the entire stay');
        }
        confirmed = updated;
      });
    } finally {
      await session.endSession();
    }
    if (!confirmed) throw new ServiceUnavailableException('The reservation could not be confirmed');
    return confirmed;
  }

  private async assertPoliciesAccepted(reservation: HotelReservationDocument): Promise<void> {
    if (!this.acceptances) {
      throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    }
    const accepted = await this.acceptances.exists({
      bookingType: PolicyBookingType.Hotel,
      bookingId: reservation._id,
      userId: reservation.userId,
    }).exec();
    if (!accepted) throw new ConflictException('Accept the provider policies before the reservation can be confirmed');
  }

  /** Sends one GEN-01 confirmation. A retry sends it only when the previous attempt did not finish. */
  private async notifyOnce(reservation: HotelReservationDocument): Promise<void> {
    const claimed = await this.requireReservations().updateOne(
      { _id: reservation._id, status: HotelReservationStatus.Confirmed, confirmationNotifiedAt: null },
      { $set: { confirmationNotifiedAt: this.now() } },
    ).exec();
    if (claimed.modifiedCount !== 1) return;
    try {
      if (!this.notifications) throw new ServiceUnavailableException('Notifications are unavailable because the database is not configured');
      const hotel = await this.hotels?.findById(reservation.hotelId).select('name').lean().exec();
      const roomNames = reservation.rooms.map((room) => room.name).join(', ');
      await this.notifications.createNotification(reservation.userId.toString(), {
        type: NotificationType.BookingConfirmation,
        category: NotificationCategory.Booking,
        title: `Reservation ${reservation.bookingReference} confirmed`,
        message: `Reservation ${reservation.bookingReference} at ${hotel?.name ?? 'the hotel'} is confirmed. `
          + `Check-in ${reservation.checkIn}, check-out ${reservation.checkOut}. `
          + `Rooms: ${roomNames}. Total ${reservation.totalAmount.value} ${reservation.totalAmount.currency}.`,
        bookingId: reservation._id.toString(),
      });
    } catch (error) {
      await this.requireReservations().updateOne(
        { _id: reservation._id },
        { $set: { confirmationNotifiedAt: null } },
      ).exec();
      this.logger.error(`Could not notify the owner of hotel reservation ${reservation._id.toString()}`);
      throw error instanceof ServiceUnavailableException
        ? error
        : new ServiceUnavailableException('The reservation is confirmed, but the notification could not be sent');
    }
  }

  private now(): Date {
    return (this.clock ?? (() => new Date()))();
  }

  private requireReservations(): Model<HotelReservation> {
    if (!this.reservations) {
      throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    }
    return this.reservations;
  }

  private requireRooms(): Model<HotelRoom> {
    if (!this.rooms) {
      throw new ServiceUnavailableException('Hotel reservations are unavailable because the database is not configured');
    }
    return this.rooms;
  }
}

type HotelReservationDocument = HydratedDocument<HotelReservation>;

function assertPayment(payment: VerifiedHotelPayment): void {
  if (!Types.ObjectId.isValid(payment.reservationId)) throw new NotFoundException('Reservation not found');
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(payment.paymentId ?? '')) {
    throw new ConflictException('The verified payment id is not valid');
  }
  if (payment.outcome !== 'succeeded' && payment.outcome !== 'failed' && payment.outcome !== 'unverified') {
    throw new ConflictException('An unverified payment cannot confirm the reservation');
  }
}
