import {
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { Flight } from '../flights/schemas/flight.schema';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { TripType } from '../flights/round-trip';
import { HotelReservationConfirmationService } from '../hotel-bookings/hotel-reservation-confirmation.service';
import { HotelReservation } from '../hotel-bookings/schemas/hotel-reservation.schema';
import {
  NotificationCategory,
  NotificationType,
} from '../notifications/notification.constants';
import { NotificationService } from '../notifications/notification.service';
import { PolicyBookingType } from './dto/booking-policies.dto';
import type { PaymentDocument } from './schemas/payment.schema';

export class PaymentInventoryUnavailable extends Error {}

@Injectable()
export class PaymentBookingService {
  constructor(
    private readonly inventory: FlightInventoryService,
    private readonly hotelConfirmation: HotelReservationConfirmationService,
    private readonly notifications: NotificationService,
    @Optional()
    @InjectModel(Flight.name)
    private readonly flightRecords?: Model<Flight>,
    @Optional()
    @InjectModel(FlightBooking.name)
    private readonly flights?: Model<FlightBooking>,
    @Optional()
    @InjectModel(HotelReservation.name)
    private readonly hotels?: Model<HotelReservation>,
  ) {}

  async get(type: PolicyBookingType, id: Types.ObjectId) {
    const projection = 'userId status holdExpiresAt totalAmount';
    return type === PolicyBookingType.Flight
      ? this.model(this.flights).findById(id).select(projection).lean().exec()
      : this.model(this.hotels).findById(id).select(projection).lean().exec();
  }

  async confirm(
    payment: PaymentDocument,
    session: ClientSession,
  ): Promise<boolean> {
    try {
      if (payment.bookingType === PolicyBookingType.Hotel) {
        await this.hotelConfirmation.confirmInTransaction(
          payment.bookingId,
          String(payment._id),
          session,
          payment,
        );
        return true;
      }
      return await this.confirmFlight(payment, session);
    } catch (error) {
      if (
        error instanceof ConflictException ||
        error instanceof NotFoundException
      )
        throw new PaymentInventoryUnavailable();
      throw error;
    }
  }

  async notifyConfirmedPayment(payment: PaymentDocument): Promise<void> {
    if (payment.bookingType === PolicyBookingType.Hotel) {
      await this.hotelConfirmation.notifyVerifiedPayment(
        payment.bookingId,
        String(payment._id),
      );
      return;
    }

    const booking = await this.model(this.flights)
      .findById(payment.bookingId)
      .select(
        'bookingReference flightId returnFlightId seats passengers totalAmount',
      )
      .lean()
      .exec();
    if (!booking) throw new NotFoundException('Confirmed flight booking not found');
    const flightIds = [booking.flightId, booking.returnFlightId].filter(Boolean);
    const flights = await this.model(this.flightRecords)
      .find({ _id: { $in: flightIds } })
      .select('flightNumber departureAirport arrivalAirport')
      .lean<
        Array<
          Pick<Flight, 'flightNumber' | 'departureAirport' | 'arrivalAirport'>
        >
      >()
      .exec();
    if (flights.length !== flightIds.length)
      throw new ServiceUnavailableException('Flight details are unavailable for the booking notification');
    const route = flights
      .map(
        (flight) =>
          `${flight.flightNumber}: ${flight.departureAirport} → ${flight.arrivalAirport}`,
      )
      .join('; ');
    const reference = booking.bookingReference ?? String(payment.bookingId);
    await this.notifications.createNotificationOnce(String(payment.userId), {
      type: NotificationType.BookingConfirmation,
      category: NotificationCategory.Booking,
      title: `Flight booking ${reference} confirmed`,
      message:
        `Flight booking ${reference} is confirmed. ${route}. ` +
        `${booking.seats} seat(s), ${booking.passengers?.length ?? booking.seats} passenger(s). ` +
        `Total ${booking.totalAmount.value} ${booking.totalAmount.currency}.`,
      eventId: `flight-payment:${payment._id}:confirmed`,
      bookingId: String(payment.bookingId),
    });
  }

  private async confirmFlight(
    payment: PaymentDocument,
    session: ClientSession,
  ): Promise<boolean> {
    const now = new Date();
    const filter = {
      _id: payment.bookingId,
      userId: payment.userId,
      'totalAmount.value': payment.amount,
      'totalAmount.currency': payment.currency,
      holdExpiresAt: { $gt: now },
    };

    const booking = await this.model(this.flights).findOneAndUpdate(
      { ...filter, status: FlightBookingStatus.PendingPayment },
      { $set: { status: FlightBookingStatus.Confirmed } },
      { session, returnDocument: 'before' },
    );
    if (!booking) return false;
    if (
      (booking.tripType === TripType.RoundTrip && !booking.returnFlightId) ||
      Boolean(booking.returnFlightId) !== Boolean(booking.returnCabinId)
    )
      throw new PaymentInventoryUnavailable();
    await this.inventory.confirmHeldSeats(
      String(booking.flightId),
      String(booking.cabinId),
      booking.seats,
      session,
    );
    if (booking.returnFlightId && booking.returnCabinId) {
      await this.inventory.confirmHeldSeats(
        String(booking.returnFlightId),
        String(booking.returnCabinId),
        booking.seats,
        session,
      );
    }
    return true;
  }

  private model<T>(model: Model<T> | undefined): Model<T> {
    if (!model)
      throw new ServiceUnavailableException('Booking storage is unavailable');
    return model;
  }
}
