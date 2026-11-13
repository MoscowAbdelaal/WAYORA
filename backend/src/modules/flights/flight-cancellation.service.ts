import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { Airport } from '../../common/reference/airport.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { NotificationCategory, NotificationType } from '../notifications/notification.constants';
import { NotificationService } from '../notifications/notification.service';
import { AirportReferenceService } from './airport-reference.service';
import { utcToLocalTime } from './airport-time';
import { CancellationNotificationSummaryDto, FlightCancellationResponseDto } from './dto/flight-cancellation-response.dto';
import { FLIGHT_CANCELLATION_HANDLER } from './flight-booking-integration';
import type { FlightCancellationHandler, FlightCancellationOutcome } from './flight-booking-integration';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { FlightStatus, assertFlightAllows, bookableFlightFilter } from './flight-status';
import { FlightSeatsService } from './flight-seats.service';
import { FlightsService, toFlightResponse } from './flights.service';
import { Flight, FlightDocument } from './schemas/flight.schema';

/** Airline cancellation of a Scheduled flight (FLT-06). */
@Injectable()
export class FlightCancellationService {
  private readonly logger = new Logger(FlightCancellationService.name);

  constructor(
    private readonly flightsService: FlightsService,
    private readonly airports: AirportReferenceService,
    @Optional() private readonly notifications?: NotificationService,
    @Optional() @Inject(FLIGHT_CANCELLATION_HANDLER) private readonly bookings?: FlightCancellationHandler,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @InjectConnection() private readonly connection?: Connection,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
    @Optional() private readonly seats?: FlightSeatsService,
  ) {}

  /**
   * Cancels the flight and its bookings in one MongoDB transaction:
   *   1. Scheduled -> Cancelled with a conditional update (only one competing request can match), and
   *      the cabin booked/held counters reset, so no seats remain reserved;
   *   2. the booking module cancels Confirmed bookings, expires Pending Payment bookings (releasing
   *      their holds), and records one idempotent 100% PAY-03 refund request per cancelled booking.
   * If any step fails, everything rolls back and the flight stays Scheduled. Refund execution via
   * Stripe happens afterwards in PAY-03 using each refund's idempotency key, so it cannot double-refund.
   * Notifications are sent only after the transaction has committed.
   */
  async cancel(actor: AuthenticatedUser, flightId: string): Promise<FlightCancellationResponseDto> {
    const flights = this.requireFlights();
    const airline = await this.flightsService.resolveOwnAirline(actor.id, 'cancel flights');
    const flight = await this.findFlight(flightId);
    if (!flight.airlineId.equals(airline._id)) {
      throw new ForbiddenException("You can only cancel your own airline's flights");
    }
    const now = this.clock.now();
    // Rejects Cancelled, Departed, and Scheduled flights whose departure time has been reached (FLT-30).
    assertFlightAllows(flight, 'cancel', now);
    if (!this.bookings) {
      throw new ServiceUnavailableException(
        'Flight cancellation is unavailable because the flight-booking integration (FLIGHT_CANCELLATION_HANDLER) is not registered',
      );
    }
    if (!this.connection) {
      throw new ServiceUnavailableException('Flight cancellation is unavailable because the database is not configured');
    }
    const zones = await this.airportZones(flight);

    const cancelledAt = now;
    let cancelled: FlightDocument | null = null;
    let outcome: FlightCancellationOutcome | undefined;
    const session = await this.connection.startSession();
    try {
      await session.withTransaction(async () => {
        cancelled = await flights.findOneAndUpdate(
          { _id: flight._id, airlineId: airline._id, ...bookableFlightFilter(now) },
          {
            $set: {
              status: FlightStatus.Cancelled,
              cancelledAt,
              cancelledBy: new Types.ObjectId(actor.id),
              'cabins.$[].bookedSeats': 0,
              'cabins.$[].heldSeats': 0,
            },
          },
          { session, returnDocument: 'after' },
        );
        if (!cancelled) throw new ConflictException('This flight was cancelled or changed by another request');
        outcome = await this.bookings!.handleFlightCancelled({ flightId: flight._id.toString(), cancelledAt }, session);
        // FLT-28: the flight's seat selections go with it (they would no longer count anyway, see FlightSeatsService).
        await this.seats?.releaseFlightSeats(flight._id, session);
      });
    } finally {
      await session.endSession();
    }
    if (!cancelled || !outcome) throw new ConflictException('This flight was cancelled or changed by another request');

    const notifications = await this.notifyAffectedUsers(cancelled, outcome, zones);
    return {
      flight: toFlightResponse(cancelled, zones.departure, zones.arrival, now),
      cancelledAt: cancelledAt.toISOString(),
      cancelledBookings: outcome.cancelledBookings.length,
      refundsRequested: outcome.cancelledBookings.length,
      releasedHolds: outcome.releasedBookings.length,
      notifications,
    };
  }

  /** One GEN-01 notification per affected booking, sent to the booking owner after commit. */
  private async notifyAffectedUsers(
    flight: FlightDocument,
    outcome: FlightCancellationOutcome,
    zones: { departure: string },
  ): Promise<CancellationNotificationSummaryDto> {
    const recipients = [
      ...outcome.cancelledBookings.map((booking) => ({ ...booking, refunded: true })),
      ...outcome.releasedBookings.map((booking) => ({ ...booking, refunded: false })),
    ];
    const unique = [...new Map(recipients.map((recipient) => [recipient.bookingId, recipient])).values()];
    if (unique.length === 0) return { sent: 0, failed: 0, skippedReason: 'No affected bookings' };
    if (!this.notifications) {
      this.logger.error(`Flight ${flight._id.toString()} was cancelled but notifications are not configured`);
      return { sent: 0, failed: 0, skippedReason: 'Notifications are not configured' };
    }

    const departure = `${utcToLocalTime(flight.departureTime, zones.departure).replace('T', ' ')} ${flight.departureAirport} local time`;
    const intro = `Flight ${flight.flightNumber} (${flight.departureAirport} to ${flight.arrivalAirport}) departing ${departure} has been cancelled by the airline.`;
    const results = await Promise.allSettled(unique.map((recipient) =>
      this.notifications!.createNotification(recipient.userId, {
        type: NotificationType.BookingCancellation,
        category: NotificationCategory.Booking,
        title: `Flight ${flight.flightNumber} cancelled`,
        message: recipient.refunded
          ? `${intro} Your booking has been cancelled and a full (100%) refund has been initiated.`
          : `${intro} Your unpaid reservation has been released and will not be confirmed.`,
        eventId: flight._id.toString(),
        bookingId: recipient.bookingId,
      })));
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed > 0) this.logger.error(`${failed} cancellation notification(s) failed for flight ${flight._id.toString()}`);
    return { sent: results.length - failed, failed };
  }

  private async airportZones(flight: FlightDocument): Promise<{ departure: string; arrival: string }> {
    let resolved: { departureAirport: Airport; arrivalAirport: Airport };
    try {
      resolved = await this.airports.requireAirports({
        departureAirport: flight.departureAirport,
        arrivalAirport: flight.arrivalAirport,
      });
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw new ServiceUnavailableException("The flight's airports are missing from the airport reference data");
      }
      throw error;
    }
    return { departure: resolved.departureAirport.time_zone, arrival: resolved.arrivalAirport.time_zone };
  }

  private async findFlight(flightId: string): Promise<FlightDocument> {
    if (!Types.ObjectId.isValid(flightId)) throw new NotFoundException('Flight not found');
    const flight = await this.requireFlights().findById(flightId);
    if (!flight) throw new NotFoundException('Flight not found');
    return flight;
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights) {
      throw new ServiceUnavailableException('Flight cancellation is unavailable because the database is not configured');
    }
    return this.flights;
  }
}
