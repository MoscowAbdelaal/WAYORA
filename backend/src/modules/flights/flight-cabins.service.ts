import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import {
  CabinInventoryResponseDto,
  CabinResponseDto,
  FlightCabinsResponseDto,
  UpdatedCabinResponseDto,
} from './dto/cabin-response.dto';
import { ConfigureCabinsDto } from './dto/configure-cabins.dto';
import { UpdateCabinDto } from './dto/update-cabin.dto';
import { FLIGHT_SEAT_HOLD_RELEASER } from './flight-booking-integration';
import type { FlightSeatHoldReleaser } from './flight-booking-integration';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { assertFlightAllows, bookableFlightFilter } from './flight-status';
import { FlightSeatsService } from './flight-seats.service';
import { seatsRemovedByResize } from './seat-layout';
import { FlightsService, validationFailed } from './flights.service';
import { Flight } from './schemas/flight.schema';

type StoredCabin = Flight['cabins'][number];

/**
 * Per-flight cabin configuration (FLT-04) and cabin edits (FLT-05). Cabins are embedded in the flight
 * document, so every write is a single atomic update on that document.
 */
@Injectable()
export class FlightCabinsService {
  constructor(
    private readonly flightsService: FlightsService,
    private readonly platformCurrency: PlatformCurrencyService,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @Inject(FLIGHT_SEAT_HOLD_RELEASER) private readonly holdReleaser?: FlightSeatHoldReleaser,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
    @Optional() private readonly seats?: FlightSeatsService,
  ) {}

  /**
   * Updates a cabin's seat count and/or price on one of the moderator's own Scheduled flights (FLT-05).
   * A seat count can never go below the seats already booked plus currently held: the check and the
   * write are one conditional update, so a concurrent hold or booking cannot slip in between.
   */
  async updateCabin(
    actor: AuthenticatedUser,
    flightId: string,
    cabinId: string,
    input: UpdateCabinDto,
  ): Promise<UpdatedCabinResponseDto> {
    const flights = this.requireFlights();
    const currency = await this.platformCurrency.getCurrency();
    if (input.totalSeats === undefined && input.price === undefined) {
      throw validationFailed([{ field: 'body', messages: ['Provide totalSeats and/or price'] }]);
    }
    const airline = await this.flightsService.resolveOwnAirline(actor.id, 'edit flights');
    const flight = await this.findFlight(flightId);
    if (!flight.airlineId.equals(airline._id)) {
      throw new ForbiddenException("You can only edit your own airline's flights");
    }
    const now = this.clock.now();
    assertFlightAllows(flight, 'edit', now);
    if (!Types.ObjectId.isValid(cabinId) || !flight.cabins.some((cabin) => cabin._id.equals(cabinId))) {
      throw new NotFoundException('Cabin not found');
    }
    assertStoredCabinCurrency(flight.cabins.find((cabin) => cabin._id.equals(cabinId))!, currency);
    const cabinObjectId = new Types.ObjectId(cabinId);

    if (input.totalSeats !== undefined && this.holdReleaser) {
      // Expired holds must not count toward the limit; the booking module releases them first.
      await this.holdReleaser.releaseExpiredHolds(flightId);
    }
    // FLT-28: the seat layout is generated from totalSeats, so a lower count must not remove a selected seat.
    // A seat selection touches the flight's updatedAt in its transaction, so when seats would be removed the write
    // below also requires the updatedAt read before this check: a seat selected in between fails it (409).
    let unchangedSince: Date | undefined;
    if (input.totalSeats !== undefined && this.seats) {
      const cabin = flight.cabins.find((entry) => entry._id.equals(cabinObjectId))!;
      if (seatsRemovedByResize(cabin.type, cabin.totalSeats, input.totalSeats).length > 0) unchangedSince = flight.updatedAt;
      await this.seats.assertResizeKeepsHeldSeats(flight._id, cabin, input.totalSeats, now);
    }

    const set: Record<string, number | string> = {};
    if (input.totalSeats !== undefined) set['cabins.$[cabin].totalSeats'] = input.totalSeats;
    if (input.price !== undefined) {
      set['cabins.$[cabin].price'] = input.price;
      set['cabins.$[cabin].currency'] = currency;
    }
    const updated = await flights.findOneAndUpdate(
      {
        _id: flight._id,
        airlineId: airline._id,
        ...bookableFlightFilter(now),
        'cabins._id': cabinObjectId,
        ...(input.totalSeats !== undefined ? { $expr: seatsCoverReservations(cabinObjectId, input.totalSeats) } : {}),
        ...(unchangedSince ? { updatedAt: unchangedSince } : {}),
      },
      { $set: set },
      { returnDocument: 'after', runValidators: true, arrayFilters: [{ 'cabin._id': cabinObjectId }] },
    );

    if (!updated) {
      const current = await this.findFlight(flightId);
      assertFlightAllows(current, 'edit', this.clock.now());
      const cabin = current.cabins.find((entry) => entry._id.equals(cabinObjectId));
      if (!cabin) throw new NotFoundException('Cabin not found');
      if (input.totalSeats !== undefined) {
        const booked = cabin.bookedSeats ?? 0;
        const held = cabin.heldSeats ?? 0;
        if (input.totalSeats < booked + held) {
          const message =
            `totalSeats cannot be lower than the ${booked + held} seats already booked or held ` +
            `(${booked} booked, ${held} held)`;
          throw new ConflictException({ message: [message], errors: [{ field: 'totalSeats', messages: [message] }] });
        }
      }
      throw new ConflictException('The cabin changed while it was being edited; reload and try again');
    }

    const cabin = updated.cabins.find((entry) => entry._id.equals(cabinObjectId))!;
    return { flightId: updated._id.toString(), cabin: toCabinInventoryResponse(cabin, currency) };
  }

  /** Adds cabin categories to one of the moderator's own Scheduled flights. */
  async addCabins(actor: AuthenticatedUser, flightId: string, input: ConfigureCabinsDto): Promise<FlightCabinsResponseDto> {
    const flights = this.requireFlights();
    const currency = await this.platformCurrency.getCurrency();
    const airline = await this.flightsService.resolveOwnAirline(actor.id, 'configure cabins');
    const flight = await this.findFlight(flightId);
    if (!flight.airlineId.equals(airline._id)) {
      throw new ForbiddenException("You can only configure cabins for your own airline's flights");
    }
    const now = this.clock.now();
    assertFlightAllows(flight, 'configure cabins', now);

    const types = input.cabins.map((cabin) => cabin.type);
    assertCategoriesAvailable(flight.cabins, types);

    const cabins = input.cabins.map((cabin) => ({
      _id: new Types.ObjectId(),
      type: cabin.type,
      totalSeats: cabin.totalSeats,
      price: cabin.price,
      currency,
      freeBaggageAllowance: cabin.freeBaggageAllowance,
      maxBaggageWeightKg: cabin.maxBaggageWeightKg,
      bookedSeats: 0,
      heldSeats: 0,
    }));
    // One conditional update: concurrent requests cannot add the same category twice, and the whole
    // set is appended together or not at all.
    const updated = await flights.findOneAndUpdate(
      {
        _id: flight._id,
        airlineId: airline._id,
        ...bookableFlightFilter(now),
        'cabins.type': { $nin: types },
      },
      { $push: { cabins: { $each: cabins } } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) {
      const current = await this.findFlight(flightId);
      assertFlightAllows(current, 'configure cabins', this.clock.now());
      assertCategoriesAvailable(current.cabins, types);
      throw new ConflictException('The flight changed while cabins were being configured; please retry');
    }
    return toFlightCabinsResponse(updated._id, updated.cabins, currency);
  }

  /**
   * Read access for downstream modules (flight search, booking, FLT-05/FLT-08/FLT-22).
   * Returns the configured cabins of any flight; callers apply their own visibility rules.
   */
  async getFlightCabins(flightId: string): Promise<FlightCabinsResponseDto> {
    const currency = await this.platformCurrency.getCurrency();
    const flight = await this.findFlight(flightId);
    return toFlightCabinsResponse(flight._id, flight.cabins, currency);
  }

  private async findFlight(flightId: string) {
    const flights = this.requireFlights();
    if (!Types.ObjectId.isValid(flightId)) throw new NotFoundException('Flight not found');
    const flight = await flights.findById(flightId).select('airlineId status departureTime cabins updatedAt');
    if (!flight) throw new NotFoundException('Flight not found');
    return flight;
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights) {
      throw new ServiceUnavailableException('Cabin configuration is unavailable because the database is not configured');
    }
    return this.flights;
  }
}

function assertCategoriesAvailable(existing: StoredCabin[], requested: string[]): void {
  const taken = requested.filter((type) => existing.some((cabin) => cabin.type === type));
  if (taken.length === 0) return;
  const message = `This flight already has a cabin for: ${taken.join(', ')}`;
  throw new ConflictException({ message: [message], errors: [{ field: 'cabins', messages: [message] }] });
}

function toFlightCabinsResponse(flightId: Types.ObjectId, cabins: StoredCabin[], currency: string): FlightCabinsResponseDto {
  return { flightId: flightId.toString(), cabins: cabins.map((cabin) => toCabinResponse(cabin, currency)) };
}

/** True when the target cabin's new seat count covers its booked plus held seats (missing counters count as 0). */
function seatsCoverReservations(cabinId: Types.ObjectId, totalSeats: number) {
  return {
    $anyElementTrue: [{
      $map: {
        input: '$cabins',
        as: 'cabin',
        in: {
          $and: [
            { $eq: ['$$cabin._id', cabinId] },
            {
              $gte: [
                totalSeats,
                { $add: [{ $ifNull: ['$$cabin.bookedSeats', 0] }, { $ifNull: ['$$cabin.heldSeats', 0] }] },
              ],
            },
          ],
        },
      },
    }],
  };
}

function toCabinInventoryResponse(cabin: StoredCabin, currency: string): CabinInventoryResponseDto {
  return { ...toCabinResponse(cabin, currency), bookedSeats: cabin.bookedSeats ?? 0, heldSeats: cabin.heldSeats ?? 0 };
}

function toCabinResponse(cabin: StoredCabin, currency: string): CabinResponseDto {
  assertStoredCabinCurrency(cabin, currency);
  return {
    id: cabin._id.toString(),
    type: cabin.type,
    totalSeats: cabin.totalSeats,
    price: cabin.price,
    currency,
    freeBaggageAllowance: cabin.freeBaggageAllowance,
    maxBaggageWeightKg: cabin.maxBaggageWeightKg,
  };
}

export function assertStoredCabinCurrency(cabin: Pick<StoredCabin, 'currency'>, configured: string): void {
  if (cabin.currency !== configured) {
    throw new ServiceUnavailableException(
      `Stored cabin currency ${cabin.currency ?? '(missing)'} does not match configured platform currency ${configured}; migrate stored prices before serving them`,
    );
  }
}
