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
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { Airport } from '../../common/reference/airport.schema';
import type { AuthenticatedUser } from '../auth/auth-session.service';
import { NotificationCategory, NotificationType } from '../notifications/notification.constants';
import { NotificationService } from '../notifications/notification.service';
import { AirportReferenceService } from './airport-reference.service';
import { airportClock, assertAirportZones } from './airport-time';
import { FlightScheduleUpdateResponseDto, ScheduleNotificationSummaryDto } from './dto/flight-schedule-update-response.dto';
import { UpdateFlightDto } from './dto/update-flight.dto';
import { FLIGHT_BOOKING_EDIT_GUARD, FLIGHT_BOOKING_NOTIFICATION_SOURCE } from './flight-booking-integration';
import type { FlightBookingEditGuard, FlightBookingNotificationSource } from './flight-booking-integration';
import { FLIGHT_CLOCK, systemFlightClock } from './flight-clock';
import type { FlightClock } from './flight-clock';
import { assertFlightAllows, bookableFlightFilter } from './flight-status';
import {
  FieldError,
  FlightsService,
  convertLocalTime,
  duplicateFlight,
  isDuplicateKeyError,
  toFlightResponse,
  validationFailed,
} from './flights.service';
import { Flight, FlightDocument } from './schemas/flight.schema';

/** Schedule editing for an airline moderator's own Scheduled flights (FLT-05). */
@Injectable()
export class FlightEditingService {
  private readonly logger = new Logger(FlightEditingService.name);

  constructor(
    private readonly flightsService: FlightsService,
    private readonly airports: AirportReferenceService,
    @Optional() private readonly notifications?: NotificationService,
    @Optional() @Inject(FLIGHT_BOOKING_NOTIFICATION_SOURCE)
    private readonly bookings?: FlightBookingNotificationSource,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
    @Optional() @Inject(FLIGHT_BOOKING_EDIT_GUARD)
    private readonly bookingEditGuard?: FlightBookingEditGuard,
  ) {}

  /**
   * Updates departure and/or arrival times entered in airport-local time. Airports may change only
   * before the first booking; a route change and its booking-history check share a Mongo transaction.
   * The full schedule is
   * revalidated, the save is conditional on the times not having changed meanwhile, and owners of
   * Confirmed bookings are notified only after a successful save that actually changed a time.
   */
  async updateSchedule(
    actor: AuthenticatedUser,
    flightId: string,
    input: UpdateFlightDto,
  ): Promise<FlightScheduleUpdateResponseDto> {
    const flights = this.requireFlights();
    if (input.departureTime === undefined && input.arrivalTime === undefined &&
      input.departureAirport === undefined && input.arrivalAirport === undefined) {
      throw validationFailed([{ field: 'body', messages: ['Provide a schedule or airport change'] }]);
    }
    const airline = await this.flightsService.resolveOwnAirline(actor.id, 'edit flights');
    const flight = await this.findFlight(flightId);
    if (!flight.airlineId.equals(airline._id)) {
      throw new ForbiddenException("You can only edit your own airline's flights");
    }
    const now = this.clock.now();
    assertFlightAllows(flight, 'edit', now);
    const requestedDeparture = input.departureAirport?.trim().toUpperCase() ?? flight.departureAirport;
    const requestedArrival = input.arrivalAirport?.trim().toUpperCase() ?? flight.arrivalAirport;
    const airportsChanged = requestedDeparture !== flight.departureAirport || requestedArrival !== flight.arrivalAirport;
    if (airportsChanged && (input.departureTime === undefined || input.arrivalTime === undefined)) {
      throw validationFailed([{ field: 'body', messages: ['When changing an airport, provide both departureTime and arrivalTime in the new airports’ local time zones'] }]);
    }
    if (requestedDeparture === requestedArrival) {
      throw validationFailed([{ field: 'arrivalAirport', messages: ['arrivalAirport must differ from departureAirport'] }]);
    }
    const { departureAirport, arrivalAirport } = airportsChanged
      ? await this.airports.requireAirports({ departureAirport: requestedDeparture, arrivalAirport: requestedArrival })
      : await this.storedAirports(flight);
    // GEN-06: both zones are needed (input conversion, response, notification); never fall back to UTC or a guess.
    assertAirportZones([
      [departureAirport.iata_code, departureAirport.time_zone],
      [arrivalAirport.iata_code, arrivalAirport.time_zone],
    ]);

    const errors: FieldError[] = [];
    const departure = input.departureTime === undefined
      ? { utc: flight.departureTime, localDate: flight.departureLocalDate }
      : convertLocalTime('departureTime', input.departureTime, departureAirport, errors);
    const arrival = input.arrivalTime === undefined
      ? { utc: flight.arrivalTime }
      : convertLocalTime('arrivalTime', input.arrivalTime, arrivalAirport, errors);
    if (departure && departure.utc.getTime() <= now.getTime()) {
      errors.push({ field: 'departureTime', messages: ['departureTime must be in the future'] });
    }
    if (departure && arrival && arrival.utc.getTime() <= departure.utc.getTime()) {
      errors.push({ field: 'arrivalTime', messages: ['arrivalTime must be later than departureTime (compared in UTC)'] });
    }
    if (errors.length > 0 || !departure || !arrival) throw validationFailed(errors);

    const zones = { departure: departureAirport.time_zone, arrival: arrivalAirport.time_zone };
    const unchanged = !airportsChanged && departure.utc.getTime() === flight.departureTime.getTime()
      && arrival.utc.getTime() === flight.arrivalTime.getTime();
    if (unchanged) {
      return {
        flight: toFlightResponse(flight, zones.departure, zones.arrival, now),
        notifications: { sent: 0, failed: 0, skippedReason: 'Schedule unchanged' },
      };
    }

    const duplicateFilter = {
      _id: { $ne: flight._id },
      airlineId: flight.airlineId,
      flightNumber: flight.flightNumber,
      departureLocalDate: departure.localDate,
    };
    if (departure.localDate !== flight.departureLocalDate && await flights.exists(duplicateFilter)) {
      throw duplicateFlight(departure.localDate);
    }

    let updated: FlightDocument | null;
    let session: ClientSession | undefined;
    try {
      if (airportsChanged) {
        if (!this.bookingEditGuard) {
          throw new ServiceUnavailableException('Flight route editing is unavailable because booking history cannot be checked');
        }
        session = await flights.db.startSession();
        let transactionUpdate: FlightDocument | null = null;
        await session.withTransaction(async () => {
          if (await this.bookingEditGuard!.hasAnyBooking(flightId, session)) {
            throw new ConflictException('Airports cannot be changed after a booking has been made for this flight');
          }
          transactionUpdate = await this.saveSchedule(flights, flight, airline._id, departure, arrival, requestedDeparture, requestedArrival, now, session);
          if (!transactionUpdate) throw new ConflictException('The flight schedule changed while it was being edited; reload and try again');
        });
        updated = transactionUpdate;
      } else {
        updated = await this.saveSchedule(flights, flight, airline._id, departure, arrival, requestedDeparture, requestedArrival, now);
      }
    } catch (error) {
      if (isDuplicateKeyError(error)) throw duplicateFlight(departure.localDate);
      throw error;
    } finally {
      await session?.endSession();
    }
    if (!updated) {
      const current = await this.findFlight(flightId);
      assertFlightAllows(current, 'edit', this.clock.now());
      throw new ConflictException('The flight schedule changed while it was being edited; reload and try again');
    }

    const notifications = await this.notifyScheduleChange(flight, updated, zones);
    return { flight: toFlightResponse(updated, zones.departure, zones.arrival, now), notifications };
  }

  private saveSchedule(
    flights: Model<Flight>, flight: FlightDocument, airlineId: Types.ObjectId,
    departure: { utc: Date; localDate: string }, arrival: { utc: Date },
    departureAirport: string, arrivalAirport: string, now: Date, session?: ClientSession,
  ): Promise<FlightDocument | null> {
    return flights.findOneAndUpdate(
      {
        $and: [bookableFlightFilter(now), {
          _id: flight._id, airlineId, departureTime: flight.departureTime, arrivalTime: flight.arrivalTime,
          updatedAt: flight.updatedAt,
        }],
      },
      { $set: {
        departureAirport, arrivalAirport, departureTime: departure.utc, arrivalTime: arrival.utc,
        departureLocalDate: departure.localDate,
      } },
      { returnDocument: 'after', runValidators: true, ...(session ? { session } : {}) },
    ).exec();
  }

  /** Sends one GEN-01 notification per Confirmed booking, after the change has been saved. */
  private async notifyScheduleChange(
    before: FlightDocument,
    after: FlightDocument,
    zones: { departure: string; arrival: string },
  ): Promise<ScheduleNotificationSummaryDto> {
    const flightId = after._id.toString();
    if (!this.bookings) {
      this.logger.warn(
        `Flight ${flightId} schedule changed but no ${FLIGHT_BOOKING_NOTIFICATION_SOURCE} is registered; ` +
        'no Confirmed bookings can be notified',
      );
      return { sent: 0, failed: 0, skippedReason: 'No flight booking integration registered' };
    }
    if (!this.notifications) {
      this.logger.error(`Flight ${flightId} schedule changed but notifications are not configured`);
      return { sent: 0, failed: 0, skippedReason: 'Notifications are not configured' };
    }

    let bookings: Awaited<ReturnType<FlightBookingNotificationSource['listConfirmedBookings']>>;
    try {
      bookings = await this.bookings.listConfirmedBookings(flightId);
    } catch (error) {
      this.logger.error(`Could not list Confirmed bookings for flight ${flightId}: ${String(error)}`);
      return { sent: 0, failed: 0, skippedReason: 'Confirmed bookings could not be listed' };
    }

    const uniqueBookings = [...new Map(bookings.map((booking) => [booking.bookingId, booking])).values()];
    const message = scheduleChangeMessage(before, after, zones);
    const results = await Promise.allSettled(uniqueBookings.map((booking) =>
      this.notifications!.createNotification(booking.userId, {
        type: NotificationType.FlightScheduleChange,
        category: NotificationCategory.Flight,
        title: `Flight ${after.flightNumber} schedule changed`,
        message,
        eventId: flightId,
        bookingId: booking.bookingId,
      })));
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed > 0) this.logger.error(`${failed} schedule-change notification(s) failed for flight ${flightId}`);
    return { sent: results.length - failed, failed };
  }

  private async storedAirports(flight: FlightDocument): Promise<{ departureAirport: Airport; arrivalAirport: Airport }> {
    try {
      return await this.airports.requireAirports({
        departureAirport: flight.departureAirport,
        arrivalAirport: flight.arrivalAirport,
      });
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw new ServiceUnavailableException("The flight's airports are missing from the airport reference data");
      }
      throw error;
    }
  }

  private async findFlight(flightId: string): Promise<FlightDocument> {
    if (!Types.ObjectId.isValid(flightId)) throw new NotFoundException('Flight not found');
    const flight = await this.requireFlights().findById(flightId);
    if (!flight) throw new NotFoundException('Flight not found');
    return flight;
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights) {
      throw new ServiceUnavailableException('Flight editing is unavailable because the database is not configured');
    }
    return this.flights;
  }
}


function scheduleChangeMessage(
  before: FlightDocument,
  after: FlightDocument,
  zones: { departure: string; arrival: string },
): string {
  // GEN-06: an airport without a valid zone is shown in UTC (and logged), never as a wrong local time.
  const change = (from: Date, to: Date, airport: string, zone: string) => {
    const start = airportClock(from, airport, zone);
    return `${start.clock} -> ${airportClock(to, airport, zone).clock} (${start.label})`;
  };
  return (
    `The schedule of flight ${after.flightNumber} (${after.departureAirport} to ${after.arrivalAirport}) has changed. ` +
    `Departure from ${after.departureAirport}: ${change(before.departureTime, after.departureTime, after.departureAirport, zones.departure)}. ` +
    `Arrival at ${after.arrivalAirport}: ${change(before.arrivalTime, after.arrivalTime, after.arrivalAirport, zones.arrival)}.`
  );
}
