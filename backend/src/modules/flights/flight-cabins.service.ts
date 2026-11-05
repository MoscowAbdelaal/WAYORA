import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { CabinResponseDto, FlightCabinsResponseDto } from './dto/cabin-response.dto';
import { ConfigureCabinsDto } from './dto/configure-cabins.dto';
import { FlightStatus } from './flight-status';
import { FlightsService } from './flights.service';
import { Flight } from './schemas/flight.schema';

type StoredCabin = Flight['cabins'][number];

/**
 * Per-flight cabin configuration (FLT-04). Cabins are embedded in the flight document, so adding
 * them is a single atomic update: every cabin in a request is saved, or none is.
 */
@Injectable()
export class FlightCabinsService {
  constructor(
    private readonly flightsService: FlightsService,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
  ) {}

  /** Adds cabin categories to one of the moderator's own Scheduled flights. */
  async addCabins(actor: AuthenticatedUser, flightId: string, input: ConfigureCabinsDto): Promise<FlightCabinsResponseDto> {
    const flights = this.requireFlights();
    const airline = await this.flightsService.resolveOwnAirline(actor.id, 'configure cabins');
    const flight = await this.findFlight(flightId);
    if (!flight.airlineId.equals(airline._id)) {
      throw new ForbiddenException("You can only configure cabins for your own airline's flights");
    }
    assertScheduled(flight.status);

    const types = input.cabins.map((cabin) => cabin.type);
    assertCategoriesAvailable(flight.cabins, types);

    const cabins = input.cabins.map((cabin) => ({
      _id: new Types.ObjectId(),
      type: cabin.type,
      totalSeats: cabin.totalSeats,
      price: cabin.price,
      freeBaggageAllowance: cabin.freeBaggageAllowance,
      maxBaggageWeightKg: cabin.maxBaggageWeightKg,
    }));
    // One conditional update: concurrent requests cannot add the same category twice, and the whole
    // set is appended together or not at all.
    const updated = await flights.findOneAndUpdate(
      {
        _id: flight._id,
        airlineId: airline._id,
        status: FlightStatus.Scheduled,
        'cabins.type': { $nin: types },
      },
      { $push: { cabins: { $each: cabins } } },
      { new: true, runValidators: true },
    );
    if (!updated) {
      const current = await this.findFlight(flightId);
      assertScheduled(current.status);
      assertCategoriesAvailable(current.cabins, types);
      throw new ConflictException('The flight changed while cabins were being configured; please retry');
    }
    return toFlightCabinsResponse(updated._id, updated.cabins);
  }

  /**
   * Read access for downstream modules (flight search, booking, FLT-05/FLT-08/FLT-22).
   * Returns the configured cabins of any flight; callers apply their own visibility rules.
   */
  async getFlightCabins(flightId: string): Promise<FlightCabinsResponseDto> {
    const flight = await this.findFlight(flightId);
    return toFlightCabinsResponse(flight._id, flight.cabins);
  }

  private async findFlight(flightId: string) {
    const flights = this.requireFlights();
    if (!Types.ObjectId.isValid(flightId)) throw new NotFoundException('Flight not found');
    const flight = await flights.findById(flightId).select('airlineId status cabins');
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

function assertScheduled(status: FlightStatus): void {
  if (status !== FlightStatus.Scheduled) {
    throw new ConflictException(`Cabins can only be configured for Scheduled flights; this flight is ${status}`);
  }
}

function assertCategoriesAvailable(existing: StoredCabin[], requested: string[]): void {
  const taken = requested.filter((type) => existing.some((cabin) => cabin.type === type));
  if (taken.length === 0) return;
  const message = `This flight already has a cabin for: ${taken.join(', ')}`;
  throw new ConflictException({ message: [message], errors: [{ field: 'cabins', messages: [message] }] });
}

function toFlightCabinsResponse(flightId: Types.ObjectId, cabins: StoredCabin[]): FlightCabinsResponseDto {
  return { flightId: flightId.toString(), cabins: cabins.map(toCabinResponse) };
}

function toCabinResponse(cabin: StoredCabin): CabinResponseDto {
  return {
    id: cabin._id.toString(),
    type: cabin.type,
    totalSeats: cabin.totalSeats,
    price: cabin.price,
    freeBaggageAllowance: cabin.freeBaggageAllowance,
    maxBaggageWeightKg: cabin.maxBaggageWeightKg,
  };
}
