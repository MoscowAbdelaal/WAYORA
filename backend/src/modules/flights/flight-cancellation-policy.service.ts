import { BadRequestException, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { toResponse } from '../airlines/airline-cancellation-policy.service';
import {
  CancellationPolicySnapshot,
  CancellationRefundEvaluation,
  evaluateCancellationRefund,
} from '../airlines/cancellation-refund';
import { CancellationPolicyResponseDto } from '../airlines/dto/cancellation-policy-response.dto';
import { Airline } from '../airlines/schemas/airline.schema';
import { AirportReferenceService } from './airport-reference.service';
import { Flight, FlightDocument } from './schemas/flight.schema';

export interface FlightCancellationPolicy {
  flightId: string;
  departureTime: string;
  departureAirport: string;
  /** IANA zone of the departure airport, used for calendar-day counting. */
  departureTimeZone: string;
  policy: CancellationPolicyResponseDto;
}

/**
 * Lookup and refund evaluation for flight cancellation policies (FLT-09):
 * - FLT-17 flight details: `getPolicyForFlight()` to show the airline's current tiers.
 * - FLT-26 user cancellation: `evaluateForFlight()` with the PAY-02 snapshot linked to the payment; PAY-03 refunds the
 *   returned percentage of the booking's paid amount.
 */
@Injectable()
export class FlightCancellationPolicyService {
  constructor(
    private readonly airports: AirportReferenceService,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
  ) {}

  async getPolicyForFlight(flightId: string): Promise<FlightCancellationPolicy> {
    const flight = await this.findFlight(flightId);
    const airline = await this.requireAirlines().findById(flight.airlineId).select('cancellationPolicy');
    if (!airline) throw new ServiceUnavailableException("The flight's airline no longer exists");
    return {
      flightId: flight._id.toString(),
      departureTime: flight.departureTime.toISOString(),
      departureAirport: flight.departureAirport,
      departureTimeZone: await this.departureTimeZone(flight),
      policy: toResponse(airline._id, airline.cancellationPolicy),
    };
  }

  /** Captures the exact cancellation policy currently in force for a flight. */
  async snapshotForFlight(flightId: string, capturedAt = new Date()): Promise<CancellationPolicySnapshot> {
    const { policy } = await this.getPolicyForFlight(flightId);
    return {
      airlineId: policy.airlineId,
      version: policy.version,
      tiers: policy.tiers.map((tier) => ({ ...tier })),
      capturedAt,
    };
  }

  /**
   * Refund percentage for cancelling a booking on this flight at `cancelledAt`, evaluated against the
   * snapshot the booking was made under (never the airline's current policy). Pure apart from reading
   * the flight's departure time and airport time zone; it never creates refunds.
   */
  async evaluateForFlight(
    flightId: string,
    snapshot: CancellationPolicySnapshot,
    cancelledAt = new Date(),
    session?: ClientSession,
    options: { allowPriorFlightPolicy?: boolean } = {},
  ): Promise<CancellationRefundEvaluation & { policyVersion: number }> {
    const flight = await this.findFlight(flightId, session);
    if (!options.allowPriorFlightPolicy && !flight.airlineId.equals(snapshot.airlineId)) {
      throw new BadRequestException("The policy snapshot does not belong to this flight's airline");
    }
    const evaluation = evaluateCancellationRefund(snapshot.tiers, flight.departureTime, cancelledAt, await this.departureTimeZone(flight));
    return { ...evaluation, policyVersion: snapshot.version };
  }

  private async departureTimeZone(flight: FlightDocument): Promise<string> {
    try {
      return await this.airports.getTimeZone(flight.departureAirport, 'departureAirport');
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw new ServiceUnavailableException("The flight's departure airport is missing from the airport reference data");
      }
      throw error;
    }
  }

  private async findFlight(flightId: string, session?: ClientSession): Promise<FlightDocument> {
    if (!Types.ObjectId.isValid(flightId)) throw new NotFoundException('Flight not found');
    if (!this.flights) {
      throw new ServiceUnavailableException('Cancellation policies are unavailable because the database is not configured');
    }
    const flight = await this.flights.findById(flightId).select('airlineId departureTime departureAirport').session(session ?? null);
    if (!flight) throw new NotFoundException('Flight not found');
    return flight;
  }

  private requireAirlines(): Model<Airline> {
    if (!this.airlines) {
      throw new ServiceUnavailableException('Cancellation policies are unavailable because the database is not configured');
    }
    return this.airlines;
  }
}
