import {
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { UserRole } from '../auth/schemas/user.schema';
import { HOTEL_SEARCH_CLOCK, type HotelSearchClock } from '../hotels/hotel-search.service';
import { utcCalendarDate } from '../hotels/hotel-stay-availability';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { HotelReview } from '../hotels/schemas/hotel-review.schema';
import { PolicyBookingType } from '../payments/dto/booking-policies.dto';
import { RefundBookingType } from '../payments/refund-status';
import { RefundService } from '../payments/refund.service';
import { Payment } from '../payments/schemas/payment.schema';
import { PolicyAcceptance } from '../payments/schemas/policy-acceptance.schema';
import { HotelReservationDetailDto, HotelReservationGroupsDto } from './dto/hotel-reservation-detail.dto';
import { HotelReservationStatus } from './hotel-reservation-status';
import { HotelReservation } from './schemas/hotel-reservation.schema';

type StoredReservation = HotelReservation & { _id: Types.ObjectId; createdAt: Date };

/** Which of the three list groups a persisted reservation belongs to. */
export function hotelReservationGroup(
  status: HotelReservationStatus,
  checkOut: string,
  today: string,
): keyof HotelReservationGroupsDto {
  if (status === HotelReservationStatus.Cancelled || status === HotelReservationStatus.Expired) return 'cancelled';
  if (status === HotelReservationStatus.Completed || checkOut <= today) return 'past';
  return 'upcoming';
}

/**
 * Lists and reads hotel reservations for the authenticated account (HTL-20).
 * The account id comes from the session. A stored status is returned unchanged.
 */
@Injectable()
export class HotelReservationReadService {
  constructor(
    @Optional() @InjectModel(HotelReservation.name) private readonly reservations?: Model<HotelReservation>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional() @Inject(HOTEL_SEARCH_CLOCK) private readonly clock?: HotelSearchClock,
    @Optional() private readonly refunds?: RefundService,
    @Optional() @InjectModel(Payment.name) private readonly payments?: Model<Payment>,
    @Optional() @InjectModel(PolicyAcceptance.name) private readonly acceptances?: Model<PolicyAcceptance>,
    @Optional() @InjectModel(HotelReview.name) private readonly reviews?: Model<HotelReview>,
  ) {}

  async hasUpcomingConfirmedBooking(userId: string, asOf: Date): Promise<boolean> {
    return Boolean(await this.requireReservations()
      .exists({
        userId: ownerId(userId),
        status: HotelReservationStatus.Confirmed,
        checkOut: { $gt: utcCalendarDate(asOf) },
      })
      .exec());
  }

  async listOwn(actor: AuthenticatedUser): Promise<HotelReservationGroupsDto> {
    const records = await this.requireReservations()
      .find({ userId: ownerId(actor.id) })
      .lean<StoredReservation[]>()
      .exec();
    const details = await this.toDetails(records);
    const today = utcCalendarDate(this.now());
    const groups: HotelReservationGroupsDto = { upcoming: [], past: [], cancelled: [] };
    records.forEach((record, index) => {
      groups[hotelReservationGroup(record.status, record.checkOut, today)].push(details[index]);
    });
    groups.upcoming.sort(byCheckIn);
    groups.past.sort(byCheckOutDescending);
    groups.cancelled.sort(byCreatedDescending);
    return groups;
  }

  async getOne(actor: AuthenticatedUser, reservationId: string): Promise<HotelReservationDetailDto> {
    if (!Types.ObjectId.isValid(reservationId)) throw new NotFoundException('Reservation not found');
    const ownedByCaller = actor.role !== UserRole.Administrator;
    const record = await this.requireReservations().findOne({
      _id: new Types.ObjectId(reservationId),
      ...(ownedByCaller ? { userId: ownerId(actor.id) } : {}),
    }).lean<StoredReservation>().exec();
    if (!record) throw new NotFoundException('Reservation not found');
    const [[detail], refund, payment, reviewState] = await Promise.all([
      this.toDetails([record]),
      this.refunds?.findForBooking(record._id, RefundBookingType.Hotel),
      this.payments?.findOne({ bookingId: record._id, bookingType: PolicyBookingType.Hotel, userId: record.userId })
        .select('status acceptanceId').lean().exec(),
      ownedByCaller ? this.reviewState(record) : undefined,
    ]);
    const receipt = payment && await this.acceptances?.findOne({
      _id: payment.acceptanceId, bookingId: record._id, bookingType: PolicyBookingType.Hotel, userId: record.userId,
    }).select('snapshot').lean().exec();
    return {
      ...detail,
      ...(refund ? { refund } : {}),
      ...(payment ? { payment: { id: String(payment._id), status: payment.status } } : {}),
      ...(receipt?.snapshot.bookingType === PolicyBookingType.Hotel ? { acceptedPolicies: receipt.snapshot.policies } : {}),
      ...reviewState,
    };
  }

  private async reviewState(record: StoredReservation): Promise<Pick<HotelReservationDetailDto, 'reviewStatus' | 'review'>> {
    if (!this.reviews) return {};
    if (record.status !== HotelReservationStatus.Completed &&
      !(record.status === HotelReservationStatus.Confirmed && record.checkOut <= utcCalendarDate(this.now()))) return {};
    const review = await this.reviews.findOne({ reservationId: record._id, userId: record.userId })
      .select('_id reservationId hotelId rating text createdAt updatedAt').lean<{
        _id: Types.ObjectId;
        reservationId: Types.ObjectId;
        hotelId: Types.ObjectId;
        rating: number;
        text?: string;
        createdAt: Date;
        updatedAt: Date;
      }>().exec();
    if (!review) return { reviewStatus: 'eligible' };
    return {
      reviewStatus: 'submitted',
      review: {
        id: review._id.toString(),
        reservationId: review.reservationId.toString(),
        hotelId: review.hotelId.toString(),
        rating: review.rating,
        text: review.text ?? '',
        createdAt: review.createdAt.toISOString(),
        updatedAt: review.updatedAt.toISOString(),
      },
    };
  }

  private async toDetails(records: StoredReservation[]): Promise<HotelReservationDetailDto[]> {
    const hotelIds = [...new Set(records.map((record) => record.hotelId.toString()))].map((id) => new Types.ObjectId(id));
    const hotels = hotelIds.length === 0 || !this.hotels
      ? []
      : await this.hotels.find({ _id: { $in: hotelIds } }).select('name').lean().exec();
    const names = new Map(hotels.map((hotel) => [hotel._id.toString(), hotel.name]));
    return records.map((record) => ({
      id: record._id.toString(),
      bookingReference: record.bookingReference,
      status: record.status,
      hotelId: record.hotelId.toString(),
      hotelName: names.get(record.hotelId.toString()) ?? null,
      city: { city_id: record.cityId, name: record.cityName },
      country: { code: record.countryCode, name: record.countryName },
      checkIn: record.checkIn,
      checkOut: record.checkOut,
      nights: record.nights,
      rooms: record.rooms.map((room) => ({
        roomId: room.roomId.toString(),
        name: room.name,
        type: room.type,
        beds: room.beds,
        maxOccupancy: room.maxOccupancy,
        adults: room.adults,
        children: [...room.children],
        pricePerNight: room.pricePerNight,
        currency: room.currency,
        totalStayPrice: room.totalStayPrice,
      })),
      totalAmount: { value: record.totalAmount.value, currency: record.totalAmount.currency },
      holdExpiresAt: record.holdExpiresAt.toISOString(),
      ...(record.confirmedAt ? { confirmedAt: record.confirmedAt.toISOString() } : {}),
      createdAt: record.createdAt.toISOString(),
    }));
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
}

function ownerId(userId: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(userId)) throw new NotFoundException('Reservation not found');
  return new Types.ObjectId(userId);
}

function byCheckIn(left: HotelReservationDetailDto, right: HotelReservationDetailDto): number {
  return left.checkIn.localeCompare(right.checkIn) || left.id.localeCompare(right.id);
}

function byCheckOutDescending(left: HotelReservationDetailDto, right: HotelReservationDetailDto): number {
  return right.checkOut.localeCompare(left.checkOut) || left.id.localeCompare(right.id);
}

function byCreatedDescending(left: HotelReservationDetailDto, right: HotelReservationDetailDto): number {
  return right.createdAt.localeCompare(left.createdAt) || left.id.localeCompare(right.id);
}
