import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { HydratedDocument, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airline } from '../airlines/schemas/airline.schema';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { FLIGHT_CLOCK, systemFlightClock } from '../flights/flight-clock';
import type { FlightClock } from '../flights/flight-clock';
import { isRoundTripCompatible, TripType } from '../flights/round-trip';
import { assertFlightAllows } from '../flights/flight-status';
import { Flight } from '../flights/schemas/flight.schema';
import { FlightBookingStatus } from './flight-booking-status';
import { CreateFlightBookingDto } from './dto/create-flight-booking.dto';
import { FlightBooking } from './schemas/flight-booking.schema';
import { FlightSeatHoldService } from './flight-seat-hold.service';
import { calculateBookingPrice, normalizePassengers } from './booking-pricing';
import { bookingReferences } from './booking-reference';

export const PAYMENT_HOLD_MS = 10 * 60 * 1000;
/** Attempts at a fresh booking reference when a generated one already exists (practically never needed). */
const BOOKING_REFERENCE_ATTEMPTS = 5;

@Injectable()
export class FlightBookingService {
  constructor(
    private readonly inventory: FlightInventoryService,
    private readonly currency: PlatformCurrencyService,
    private readonly holds: FlightSeatHoldService,
    @Optional()
    @InjectModel(FlightBooking.name)
    private readonly bookings?: Model<FlightBooking>,
    @Optional()
    @InjectModel(Flight.name)
    private readonly flights?: Model<Flight>,
    @Optional()
    @InjectModel(Airline.name)
    private readonly airlines?: Model<Airline>,
    @Optional()
    @Inject(FLIGHT_CLOCK)
    private readonly clock: FlightClock = systemFlightClock,
  ) {}

  async create(
    userId: string,
    input: CreateFlightBookingDto,
    idempotencyKey: string,
  ) {
    if (
      !idempotencyKey ||
      idempotencyKey.length > 128 ||
      !/^[\x21-\x7e]+$/.test(idempotencyKey)
    ) {
      throw new BadRequestException(
        'A valid Idempotency-Key header is required',
      );
    }
    const bookings = this.requireBookings();
    const ownerId = new Types.ObjectId(userId);
    const tripType = input.tripType ?? TripType.OneWay;
    const isReturn = tripType === TripType.RoundTrip;
    if (
      isReturn !== Boolean(input.returnFlightId && input.returnCabinId) ||
      Boolean(input.returnFlightId) !== Boolean(input.returnCabinId)
    ) {
      throw new BadRequestException(
        'Round-trip bookings require both returnFlightId and returnCabinId',
      );
    }
    if (input.flightId === input.returnFlightId)
      throw new BadRequestException(
        'A flight cannot be both segments of a round trip',
      );

    const requestDigest = createHash('sha256')
      .update(JSON.stringify({ userId, ...input, tripType }))
      .digest('hex');
    const existing = await bookings
      .findOne({ userId: ownerId, idempotencyKey })
      .exec();
    if (existing) return this.replay(existing, requestDigest);

    // Expired holds stop counting against capacity even if the scheduled worker has not run yet.
    await this.holds.releaseExpiredHolds(input.flightId);
    if (isReturn) await this.holds.releaseExpiredHolds(input.returnFlightId!);

    const flights = this.requireFlights();
    const outbound = await flights
      .findById(input.flightId)
      .select('airlineId status departureTime arrivalTime cabins')
      .exec();
    if (!outbound) throw new NotFoundException('Flight not found');
    assertFlightAllows(outbound, 'book', this.clock.now());
    const outboundAirline = await this.getActiveAirline(outbound.airlineId);
    const outboundCabin = outbound.cabins.find((cabin) =>
      cabin._id.equals(input.cabinId),
    );
    if (!outboundCabin) throw new NotFoundException('Cabin not found');

    let inbound: typeof outbound | undefined;
    let inboundCabin: (typeof outbound.cabins)[number] | undefined;
    let inboundAirline: Airline | undefined;
    if (isReturn) {
      inbound =
        (await flights
          .findById(input.returnFlightId)
          .select('airlineId status departureTime arrivalTime cabins')
          .exec()) ?? undefined;
      if (!inbound) throw new NotFoundException('Return flight not found');
      assertFlightAllows(inbound, 'book', this.clock.now());
      if (!isRoundTripCompatible(outbound, inbound))
        throw new ConflictException(
          'The return flight must depart after the outbound flight arrives',
        );
      inboundAirline = await this.getActiveAirline(inbound.airlineId);
      inboundCabin = inbound.cabins.find((cabin) =>
        cabin._id.equals(input.returnCabinId),
      );
      if (!inboundCabin) throw new NotFoundException('Return cabin not found');
    }

    const passengers = normalizePassengers(input.passengers);
    const outboundBaggage =
      outboundCabin.extraBaggage ?? outboundAirline.baggagePolicy;
    const inboundBaggage = inboundCabin
      ? (inboundCabin.extraBaggage ?? inboundAirline?.baggagePolicy)
      : null;

    const configuredCurrency = await this.currency.getCurrency();
    const pricing = calculateBookingPrice(
      passengers,
      [
        {
          cabinPrice: outboundCabin.price,
          cabinCurrency: outboundCabin.currency,
          maxBaggageWeightKg: outboundCabin.maxBaggageWeightKg,
          baggagePolicy: outboundBaggage,
        },
        ...(inboundCabin
          ? [
              {
                cabinPrice: inboundCabin.price,
                cabinCurrency: inboundCabin.currency,
                maxBaggageWeightKg: inboundCabin.maxBaggageWeightKg,
                baggagePolicy: inboundBaggage,
              },
            ]
          : []),
      ],
      configuredCurrency,
    );

    const session = await bookings.db.startSession();
    let booking: HydratedDocument<FlightBooking> | undefined;
    const now = this.clock.now();
    try {
      for (let attempt = 1; ; attempt++) {
        try {
          await session.withTransaction(async () => {
            // Every segment inventory update and its single booking write commit or roll back together.
            await this.inventory.reserveSeats(
              input.flightId,
              input.cabinId,
              passengers.length,
              session,
            );
            if (isReturn)
              await this.inventory.reserveSeats(
                input.returnFlightId!,
                input.returnCabinId!,
                passengers.length,
                session,
              );
            const [created] = await bookings.create(
              [
                {
                  userId: ownerId,
                  flightId: outbound._id,
                  cabinId: outboundCabin._id,
                  tripType,
                  returnFlightId: inbound?._id ?? null,
                  returnCabinId: inboundCabin?._id ?? null,
                  seats: passengers.length,
                  passengers,
                  bookingReference: bookingReferences.next(),
                  status: FlightBookingStatus.PendingPayment,
                  totalAmount: pricing.total,
                  holdExpiresAt: new Date(now.getTime() + PAYMENT_HOLD_MS),
                  cancelledAt: null,
                  expiredAt: null,
                  closeReason: null,
                  idempotencyKey,
                  requestDigest,
                },
              ],
              { session },
            );
            booking = created;
          });
          break;
        } catch (error) {
          // A generated booking reference collided with an existing one: the transaction rolled back; try a new one.
          if (
            isDuplicateKeyOn(error, 'bookingReference') &&
            attempt < BOOKING_REFERENCE_ATTEMPTS
          )
            continue;
          throw error;
        }
      }
    } catch (error) {
      if ((error as { code?: number })?.code === 11000) {
        const replay = await bookings
          .findOne({ userId: ownerId, idempotencyKey })
          .exec();
        if (replay) return this.replay(replay, requestDigest);
      }
      throw error;
    } finally {
      await session.endSession();
    }
    if (!booking)
      throw new ServiceUnavailableException('Booking could not be created');
    return this.toResponse(booking);
  }

  private async getActiveAirline(airlineId: Types.ObjectId): Promise<Airline> {
    const airline = await this.requireAirlines()
      .findById(airlineId)
      .select('status baggagePolicy')
      .exec();
    if (!airline || airline.status !== ProviderStatus.Active)
      throw new ConflictException(
        'Flights from inactive airlines cannot be booked',
      );
    return airline;
  }

  private replay(booking: HydratedDocument<FlightBooking>, digest: string) {
    if (booking.requestDigest !== digest)
      throw new ConflictException(
        'This Idempotency-Key was already used for a different booking request',
      );
    return this.toResponse(booking);
  }

  private toResponse(booking: HydratedDocument<FlightBooking>) {
    return {
      id: booking._id.toString(),
      bookingReference: booking.bookingReference ?? null,
      flightId: booking.flightId.toString(),
      cabinId: booking.cabinId.toString(),
      tripType: booking.tripType ?? TripType.OneWay,
      ...(booking.returnFlightId
        ? {
            returnFlightId: booking.returnFlightId.toString(),
            returnCabinId: booking.returnCabinId?.toString(),
          }
        : {}),
      status: booking.status,
      seats: booking.seats,
      passengers: booking.passengers,
      totalAmount: booking.totalAmount,
      holdExpiresAt: booking.holdExpiresAt?.toISOString() ?? null,
    };
  }

  private requireBookings(): Model<FlightBooking> {
    if (!this.bookings)
      throw new ServiceUnavailableException(
        'Flight bookings are unavailable because the database is not configured',
      );
    return this.bookings;
  }
  private requireFlights(): Model<Flight> {
    if (!this.flights)
      throw new ServiceUnavailableException(
        'Flight bookings are unavailable because the database is not configured',
      );
    return this.flights;
  }
  private requireAirlines(): Model<Airline> {
    if (!this.airlines)
      throw new ServiceUnavailableException(
        'Flight bookings are unavailable because the database is not configured',
      );
    return this.airlines;
  }
}

function isDuplicateKeyOn(error: unknown, field: string): boolean {
  const details = error as {
    code?: number;
    keyPattern?: Record<string, unknown>;
  } | null;
  return details?.code === 11000 && details.keyPattern?.[field] !== undefined;
}
