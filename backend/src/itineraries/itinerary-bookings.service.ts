import { BadRequestException, ConflictException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../modules/auth/auth-session.service';
import { FlightBooking } from '../modules/flight-bookings/schemas/flight-booking.schema';
import { HotelReservation } from '../modules/hotel-bookings/schemas/hotel-reservation.schema';
import { PlatformCurrencyService } from '../common/currency/platform-currency.service';
import { Itinerary, ItineraryDocument } from './schemas/itinerary.schema';
import { ItineraryBookingType } from './schemas/itinerary-booking-link.schema';
import { CreateItineraryBookingLinkDto } from './dto/itinerary-booking-link.dto';
import { BookingBudgetCost } from './budget-calculator.service';

const ELIGIBLE = new Set(['Confirmed', 'Completed']);
type Booking = { userId: Types.ObjectId; status: string; totalAmount: { value: number; currency: string } };

@Injectable()
export class ItineraryBookingsService {
  constructor(
    private readonly currency: PlatformCurrencyService,
    @Optional() @InjectModel(Itinerary.name) private readonly itineraries?: Model<ItineraryDocument>,
    @Optional() @InjectModel(FlightBooking.name) private readonly flights?: Model<FlightBooking>,
    @Optional() @InjectModel(HotelReservation.name) private readonly hotels?: Model<HotelReservation>,
  ) {}
  private model() {
    if (!this.itineraries) throw new ServiceUnavailableException('Itinerary persistence unavailable');
    return this.itineraries;
  }
  private id(value: string) {
    if (!Types.ObjectId.isValid(value)) throw new NotFoundException('Itinerary/day/booking link not found');
    return new Types.ObjectId(value);
  }
  private async owned(value: string, actor: AuthenticatedUser) {
    const record = await this.model().findOne({ _id: this.id(value), ownerId: this.id(actor.id) }).lean().exec();
    if (!record) throw new NotFoundException('Itinerary not found');
    return record;
  }
  private async booking(type: ItineraryBookingType, id: Types.ObjectId, ownerId: Types.ObjectId): Promise<Booking | null> {
    if (type === 'flight') {
      if (!this.flights) throw new ServiceUnavailableException('Flight bookings unavailable');
      return this.flights.findOne({ _id: id, userId: ownerId }).select('userId status totalAmount').lean().exec();
    }
    if (type !== 'hotel') throw new BadRequestException('bookingType must be flight or hotel');
    if (!this.hotels) throw new ServiceUnavailableException('Hotel bookings unavailable');
    return this.hotels.findOne({ _id: id, userId: ownerId }).select('userId status totalAmount').lean().exec();
  }
  private async amount(booking: Booking) {
    const { value, currency } = booking.totalAmount ?? {};
    if (!Number.isSafeInteger(value) || value < 1) throw new ServiceUnavailableException('Booking amount is inconsistent');
    await this.currency.assertConfigured(currency);
    const minor = BigInt(value);
    return `${minor / 100n}.${(minor % 100n).toString().padStart(2, '0')}`;
  }
  async create(value: string, actor: AuthenticatedUser, input: CreateItineraryBookingLinkDto) {
    const record = await this.owned(value, actor), dayId = this.id(input.dayId), bookingId = this.id(input.bookingId);
    if (!(record.days ?? []).some((d) => d._id.equals(dayId))) throw new NotFoundException('Itinerary day not found');
    const booking = await this.booking(input.bookingType, bookingId, record.ownerId);
    if (!booking) throw new NotFoundException('Booking not found');
    if (!ELIGIBLE.has(booking.status)) throw new ConflictException('Only Confirmed or Completed bookings can be linked');
    await this.amount(booking);
    const link = { _id: new Types.ObjectId(), bookingType: input.bookingType, bookingId };
    // Atomic duplicate and day-existence check across the entire itinerary.
    const result = await this.model().updateOne({ _id: record._id, ownerId: this.id(actor.id), 'days._id': dayId,
      $nor: [{ days: { $elemMatch: { bookingLinks: { $elemMatch: { bookingType: input.bookingType, bookingId } } } } }] },
    { $push: { 'days.$[day].bookingLinks': link } }, { arrayFilters: [{ 'day._id': dayId }] }).exec();
    if (result.modifiedCount !== 1) throw new ConflictException('Booking already linked or itinerary/day changed; reload and retry');
    return { ...link, dayId };
  }
  async list(value: string, actor: AuthenticatedUser) {
    const record = await this.owned(value, actor);
    return { items: (record.days ?? []).flatMap((day) => (day.bookingLinks ?? []).map((link) => ({ ...link, dayId: day._id }))) };
  }
  async remove(value: string, linkValue: string, actor: AuthenticatedUser) {
    const record = await this.owned(value, actor), linkId = this.id(linkValue);
    const result = await this.model().updateOne({ _id: record._id, ownerId: this.id(actor.id), 'days.bookingLinks._id': linkId },
      { $pull: { 'days.$[].bookingLinks': { _id: linkId } } }).exec();
    if (result.modifiedCount !== 1) throw new NotFoundException('Booking link not found');
    return { deleted: true };
  }
  async costs(record: Pick<Itinerary, 'ownerId' | 'days'>): Promise<BookingBudgetCost[]> {
    const costs: BookingBudgetCost[] = [], seen = new Set<string>();
    for (const day of record.days ?? []) for (const link of day.bookingLinks ?? []) {
      const key = `${link.bookingType}:${link.bookingId}`;
      if (seen.has(key)) throw new ServiceUnavailableException('Duplicate itinerary booking references');
      seen.add(key);
      const booking = await this.booking(link.bookingType, link.bookingId, record.ownerId);
      if (!booking) throw new ServiceUnavailableException('Linked booking unavailable or no longer owned');
      if (!ELIGIBLE.has(booking.status)) continue;
      costs.push({ dayId: day._id, bookingType: link.bookingType, amount: await this.amount(booking), currency: booking.totalAmount.currency });
    }
    return costs;
  }
}
