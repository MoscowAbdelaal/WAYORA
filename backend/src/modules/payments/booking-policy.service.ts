import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { toResponse as airlineCancellationPolicy } from '../airlines/airline-cancellation-policy.service';
import { Airline } from '../airlines/schemas/airline.schema';
import { ResourceAccessPolicy } from '../authorization/resource-access.policy';
import type { AccessActor } from '../authorization/resource-access.policy';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { resolveExtraBaggageRules } from '../flights/flight-baggage.service';
import { TripType } from '../flights/round-trip';
import { Flight } from '../flights/schemas/flight.schema';
import { toPolicyView as hotelCancellationPolicy } from '../hotels/hotel-cancellation-policy.service';
import { Hotel } from '../hotels/schemas/hotel.schema';
import { PolicyBookingType } from './dto/booking-policies.dto';
import type {
  AcceptBookingPoliciesDto,
  BookingPolicyReview,
  BookingPolicySnapshot,
  FlightSegmentPolicyDto,
  PolicyAcceptanceReceiptDto,
} from './dto/booking-policies.dto';
import { HotelReservationPolicySource } from './schemas/hotel-reservation-policy-source.schema';
import { PolicyAcceptance } from './schemas/policy-acceptance.schema';

type PendingBooking = {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  status: string;
  holdExpiresAt: Date | null;
};

@Injectable()
export class BookingPolicyService {
  constructor(
    private readonly resourceAccess: ResourceAccessPolicy,
    @Optional()
    @InjectModel(FlightBooking.name)
    private readonly flightBookings?: Model<FlightBooking>,
    @Optional()
    @InjectModel(HotelReservationPolicySource.name)
    private readonly hotelReservations?: Model<HotelReservationPolicySource>,
    @Optional()
    @InjectModel(Flight.name)
    private readonly flights?: Model<Flight>,
    @Optional()
    @InjectModel(Airline.name)
    private readonly airlines?: Model<Airline>,
    @Optional() @InjectModel(Hotel.name) private readonly hotels?: Model<Hotel>,
    @Optional()
    @InjectModel(PolicyAcceptance.name)
    private readonly acceptances?: Model<PolicyAcceptance>,
  ) {}

  async getPolicies(
    actor: AccessActor,
    type: PolicyBookingType,
    bookingId: string,
  ): Promise<BookingPolicyReview> {
    const { booking, policies, revision } = await this.resolve(
      actor,
      type,
      bookingId,
    );
    return { ...policies, bookingId: booking._id.toString(), revision };
  }

  async acceptPolicies(
    actor: AccessActor,
    type: PolicyBookingType,
    bookingId: string,
    input: AcceptBookingPoliciesDto,
  ): Promise<PolicyAcceptanceReceiptDto> {
    if (input.accepted !== true)
      throw new BadRequestException('Explicit policy acceptance is required');
    const { booking, policies, revision } = await this.resolve(
      actor,
      type,
      bookingId,
    );
    if (input.revision !== revision) {
      throw new ConflictException(
        'The provider policies changed. Review the current policies and accept them again.',
      );
    }

    const acceptances = requireModel(this.acceptances);
    // Ensure the unique receipt index is ready before accepting concurrent submissions.
    await acceptances.init();
    const acceptedAt = new Date();
    assertOpenHold(booking, acceptedAt);
    const receipt = await acceptances
      .findOneAndUpdate(
        {
          bookingType: type,
          bookingId: booking._id,
          userId: booking.userId,
          revision,
        },
        { $setOnInsert: { acceptedAt, snapshot: policies } },
        { upsert: true, returnDocument: 'after', runValidators: true },
      )
      .orFail()
      .exec();
    return toReceipt(receipt);
  }

  /** PAY-01 calls this before creating or retrying a payment intent, using the authenticated actor. */
  async assertAcceptedForPayment(
    actor: AccessActor,
    type: PolicyBookingType,
    bookingId: string,
  ): Promise<PolicyAcceptanceReceiptDto & { acceptanceId: string }> {
    const { booking, revision } = await this.resolve(actor, type, bookingId);
    const receipt = await requireModel(this.acceptances)
      .findOne({
        bookingType: type,
        bookingId: booking._id,
        userId: booking.userId,
        revision,
      })
      .lean()
      .exec();

    assertOpenHold(booking, new Date());
    if (!receipt)
      throw new ConflictException(
        'Accept the current provider policies before starting payment',
      );
    return { ...toReceipt(receipt), acceptanceId: receipt._id.toString() };
  }

  private async resolve(
    actor: AccessActor,
    type: PolicyBookingType,
    bookingId: string,
  ) {
    if (!Types.ObjectId.isValid(bookingId))
      throw new NotFoundException('Booking not found');

    const { booking, policies } =
      type === PolicyBookingType.Flight
        ? await this.flightPolicies(actor, bookingId)
        : await this.hotelPolicies(actor, bookingId);
    assertOpenHold(booking, new Date());

    const revision = createHash('sha256')
      .update(
        JSON.stringify({
          bookingId: booking._id.toString(),
          userId: booking.userId.toString(),
          policies,
        }),
      )
      .digest('hex');
    return { booking, policies, revision };
  }

  private async flightPolicies(actor: AccessActor, bookingId: string) {
    const booking = await requireModel(this.flightBookings)
      .findById(bookingId)
      .select(
        'userId status holdExpiresAt flightId cabinId tripType returnFlightId returnCabinId',
      )
      .lean()
      .exec();
    this.assertOwnOpenHold(actor, booking);

    const roundTrip =
      booking.tripType === TripType.RoundTrip ||
      Boolean(booking.returnFlightId || booking.returnCabinId);
    if (roundTrip && (!booking.returnFlightId || !booking.returnCabinId)) {
      throw new ConflictException('The booked return segment is unavailable');
    }
    const segments = await Promise.all([
      this.flightSegment('outbound', booking.flightId, booking.cabinId),
      ...(booking.returnFlightId && booking.returnCabinId
        ? [
            this.flightSegment(
              'return',
              booking.returnFlightId,
              booking.returnCabinId,
            ),
          ]
        : []),
    ]);
    const policies = {
      bookingType: PolicyBookingType.Flight,
      segments,
    } as const satisfies BookingPolicySnapshot;
    return { booking, policies };
  }

  private async flightSegment(
    direction: FlightSegmentPolicyDto['direction'],
    flightId: Types.ObjectId,
    cabinId: Types.ObjectId,
  ): Promise<FlightSegmentPolicyDto> {
    const flight = await requireModel(this.flights)
      .findById(flightId)
      .select('flightNumber airlineId cabins')
      .lean()
      .exec();
    const cabin = flight?.cabins?.find((entry) => entry._id.equals(cabinId));
    if (!flight || !cabin)
      throw new ConflictException('The booked flight or cabin is unavailable');

    const airline = await requireModel(this.airlines)
      .findById(flight.airlineId)
      .select('name cancellationPolicy baggagePolicy')
      .lean()
      .exec();
    if (!airline)
      throw new ConflictException('The booked airline is unavailable');

    return {
      direction,
      flightNumber: flight.flightNumber,
      airlineName: airline.name,
      cancellationPolicy: airlineCancellationPolicy(
        airline._id,
        airline.cancellationPolicy,
      ),
      baggagePolicy: {
        flightId: flight._id.toString(),
        cabinId: cabin._id.toString(),
        freeBaggageAllowance: cabin.freeBaggageAllowance,
        ...resolveExtraBaggageRules(cabin, airline.baggagePolicy),
      },
    };
  }

  private async hotelPolicies(actor: AccessActor, bookingId: string) {
    const booking = await requireModel(this.hotelReservations)
      .findById(bookingId)
      .select('userId status holdExpiresAt hotelId')
      .lean()
      .exec();
    this.assertOwnOpenHold(actor, booking);

    const hotel = await requireModel(this.hotels)
      .findById(booking.hotelId)
      .select('name cancellationPolicy checkInTime checkOutTime')
      .lean()
      .exec();
    if (!hotel) throw new ConflictException('The booked hotel is unavailable');

    const policies = {
      bookingType: PolicyBookingType.Hotel,
      hotelId: hotel._id.toString(),
      hotelName: hotel.name,
      policies: {
        checkInTime: hotel.checkInTime ?? null,
        checkOutTime: hotel.checkOutTime ?? null,
        cancellationPolicy: hotelCancellationPolicy(hotel.cancellationPolicy),
      },
    } as const satisfies BookingPolicySnapshot;
    return { booking, policies };
  }

  private assertOwnOpenHold(
    actor: AccessActor,
    booking: PendingBooking | null,
  ): asserts booking is PendingBooking {
    if (!booking) throw new NotFoundException('Booking not found');
    this.resourceAccess.assertOwnBooking(actor, booking.userId.toString());
    assertOpenHold(booking, new Date());
  }
}

function assertOpenHold(booking: PendingBooking, now: Date): void {
  if (
    booking.status !== FlightBookingStatus.PendingPayment ||
    !booking.holdExpiresAt ||
    booking.holdExpiresAt <= now
  ) {
    throw new ConflictException('The booking must have an active payment hold');
  }
}

function requireModel<T>(model: Model<T> | undefined): Model<T> {
  if (!model)
    throw new ServiceUnavailableException(
      'Booking policies are unavailable because the database is not configured',
    );
  return model;
}

function toReceipt(acceptance: PolicyAcceptance): PolicyAcceptanceReceiptDto {
  return {
    bookingType: acceptance.bookingType,
    bookingId: acceptance.bookingId.toString(),
    revision: acceptance.revision,
    acceptedAt: acceptance.acceptedAt.toISOString(),
  };
}
