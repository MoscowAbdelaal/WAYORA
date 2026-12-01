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
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { TripType } from '../flights/round-trip';
import { HotelReservationConfirmationService } from '../hotel-bookings/hotel-reservation-confirmation.service';
import { HotelReservation } from '../hotel-bookings/schemas/hotel-reservation.schema';
import { PolicyBookingType } from './dto/booking-policies.dto';
import type { PaymentDocument } from './schemas/payment.schema';

export class PaymentInventoryUnavailable extends Error {}

@Injectable()
export class PaymentBookingService {
  constructor(
    private readonly inventory: FlightInventoryService,
    private readonly hotelConfirmation: HotelReservationConfirmationService,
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
    }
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
