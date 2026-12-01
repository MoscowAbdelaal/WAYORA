import {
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
import { BaggagePolicyDto } from '../airlines/dto/baggage-policy.dto';
import { ExtraBaggageRuleSource, ExtraBaggageRulesResponseDto } from '../airlines/dto/baggage-policy-response.dto';
import { Airline } from '../airlines/schemas/airline.schema';
import { ExtraBaggagePolicy } from '../airlines/schemas/extra-baggage-policy.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { assertFlightAllows, bookableFlightFilter } from './flight-status';
import { FlightsService } from './flights.service';
import { Flight, FlightDocument } from './schemas/flight.schema';
import type { Cabin } from './schemas/cabin.schema';

/**
 * Per-cabin extra-baggage overrides and the resolved rules for booking (FLT-08).
 * Resolution order: the cabin's override, else the airline default, else no extra bags. The weight
 * limit is always the cabin's maxBaggageWeightKg (FLT-04), so it can never drift from the free allowance.
 */
@Injectable()
export class FlightBaggageService {
  constructor(
    private readonly flightsService: FlightsService,
    @Optional() private readonly platformCurrency?: PlatformCurrencyService,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  /** Sets (replaces) a cabin's override of the airline default. */
  async setCabinOverride(
    actor: AuthenticatedUser,
    flightId: string,
    cabinId: string,
    input: BaggagePolicyDto,
  ): Promise<ExtraBaggageRulesResponseDto> {
    const { flight, cabinObjectId } = await this.ownCabin(actor, flightId, cabinId);
    const override: ExtraBaggagePolicy = {
      extraBagPrice: input.extraBagPrice,
      currency: await this.requireCurrency().getCurrency(),
      maxExtraBagsPerPassenger: input.maxExtraBagsPerPassenger,
    };
    await this.writeOverride(flight._id, cabinObjectId, override);
    return this.getExtraBaggageRules(flightId, cabinId);
  }

  /** Removes a cabin's override so the airline default applies again. */
  async clearCabinOverride(actor: AuthenticatedUser, flightId: string, cabinId: string): Promise<ExtraBaggageRulesResponseDto> {
    const { flight, cabinObjectId } = await this.ownCabin(actor, flightId, cabinId);
    await this.writeOverride(flight._id, cabinObjectId, null);
    return this.getExtraBaggageRules(flightId, cabinId);
  }

  /**
   * Read access for the booking workflow (FLT-19): the price per extra bag, the maximum extra bags per
   * passenger, and the per-bag weight limit that apply to one cabin of one flight. When nothing is
   * configured, maxExtraBagsPerPassenger is 0 and the price is null, so booking must not add extra bags.
   */
  async getExtraBaggageRules(flightId: string, cabinId: string): Promise<ExtraBaggageRulesResponseDto> {
    const flight = await this.findFlight(flightId);
    const cabin = findCabin(flight, cabinId);
    const airline = cabin.extraBaggage
      ? null
      : await this.requireAirlines().findById(flight.airlineId).select('baggagePolicy');
    const rules = resolveExtraBaggageRules(cabin, airline?.baggagePolicy);
    if (rules.currency !== null) await this.requireCurrency().assertConfigured(rules.currency);
    return {
      flightId: flight._id.toString(),
      cabinId: cabin._id.toString(),
      ...rules,
    };
  }

  /** Same ownership rules as the other flight edits: own airline, active, Scheduled flight, existing cabin. */
  private async ownCabin(actor: AuthenticatedUser, flightId: string, cabinId: string) {
    const airline = await this.flightsService.resolveOwnAirline(actor.id, 'configure baggage rules');
    const flight = await this.findFlight(flightId);
    if (!flight.airlineId.equals(airline._id)) {
      throw new ForbiddenException("You can only configure baggage rules for your own airline's flights");
    }
    assertFlightAllows(flight, 'edit', this.clock.now());
    const cabin = findCabin(flight, cabinId);
    return { flight, cabinObjectId: cabin._id };
  }

  /** Conditional on the flight still being editable, so a concurrent cancellation or departure cannot slip in. */
  private async writeOverride(flightId: Types.ObjectId, cabinId: Types.ObjectId, override: ExtraBaggagePolicy | null) {
    const now = this.clock.now();
    const result = await this.requireFlights().updateOne(
      { _id: flightId, 'cabins._id': cabinId, ...bookableFlightFilter(now) },
      { $set: { 'cabins.$[cabin].extraBaggage': override } },
      { arrayFilters: [{ 'cabin._id': cabinId }], runValidators: true },
    );
    if (result.matchedCount === 0) {
      const current = await this.findFlight(flightId.toString());
      assertFlightAllows(current, 'edit', now);
      throw new NotFoundException('Cabin not found');
    }
  }

  private async findFlight(flightId: string): Promise<FlightDocument> {
    if (!Types.ObjectId.isValid(flightId)) throw new NotFoundException('Flight not found');
    const flight = await this.requireFlights().findById(flightId).select('airlineId status departureTime cabins');
    if (!flight) throw new NotFoundException('Flight not found');
    return flight;
  }

  private requireCurrency(): PlatformCurrencyService {
    if (!this.platformCurrency) {
      throw new ServiceUnavailableException('Baggage rules are unavailable because the platform currency is not configured');
    }
    return this.platformCurrency;
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights) {
      throw new ServiceUnavailableException('Baggage rules are unavailable because the database is not configured');
    }
    return this.flights;
  }

  private requireAirlines(): Model<Airline> {
    if (!this.airlines) {
      throw new ServiceUnavailableException('Baggage rules are unavailable because the database is not configured');
    }
    return this.airlines;
  }
}

export function resolveExtraBaggageRules(
  cabin: Pick<Cabin, 'extraBaggage' | 'maxBaggageWeightKg'>,
  airlinePolicy: ExtraBaggagePolicy | null | undefined,
) {
  const policy = cabin.extraBaggage ?? airlinePolicy;
  return {
    source: cabin.extraBaggage ? ExtraBaggageRuleSource.Cabin
      : airlinePolicy ? ExtraBaggageRuleSource.Airline : ExtraBaggageRuleSource.None,
    extraBagPrice: policy?.extraBagPrice ?? null,
    currency: policy?.currency ?? null,
    maxExtraBagsPerPassenger: policy?.maxExtraBagsPerPassenger ?? 0,
    maxWeightPerBagKg: cabin.maxBaggageWeightKg,
  };
}

function findCabin(flight: FlightDocument, cabinId: string) {
  const cabin = Types.ObjectId.isValid(cabinId) ? flight.cabins.find((entry) => entry._id.equals(cabinId)) : undefined;
  if (!cabin) throw new NotFoundException('Cabin not found');
  return cabin;
}
