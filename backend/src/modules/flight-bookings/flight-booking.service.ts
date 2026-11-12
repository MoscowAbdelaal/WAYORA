import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException, Optional, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { HydratedDocument, Model, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { ProviderStatus } from '../../common/provider-status';
import { Airline } from '../airlines/schemas/airline.schema';
import { FlightInventoryService } from '../flights/flight-inventory.service';
import { assertFlightAllows } from '../flights/flight-status';
import { FLIGHT_CLOCK, systemFlightClock } from '../flights/flight-clock';
import type { FlightClock } from '../flights/flight-clock';
import { Flight } from '../flights/schemas/flight.schema';
import { FlightBookingStatus } from './flight-booking-status';
import { CreateFlightBookingDto } from './dto/create-flight-booking.dto';
import { FlightBooking } from './schemas/flight-booking.schema';

const PAYMENT_HOLD_MS = 10 * 60 * 1000;

@Injectable()
export class FlightBookingService {
  constructor(
    private readonly inventory: FlightInventoryService,
    private readonly currency: PlatformCurrencyService,
    @Optional() @InjectModel(FlightBooking.name) private readonly bookings?: Model<FlightBooking>,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
    @Optional() @InjectModel(Airline.name) private readonly airlines?: Model<Airline>,
    @Optional() @Inject(FLIGHT_CLOCK) private readonly clock: FlightClock = systemFlightClock,
  ) {}

  async create(userId: string, input: CreateFlightBookingDto) {
    const bookings = this.requireBookings();
    const flights = this.requireFlights();
    const flight = await flights.findById(input.flightId).select('airlineId status departureTime cabins');
    if (!flight) throw new NotFoundException('Flight not found');
    assertFlightAllows(flight, 'book', this.clock.now());
    const airline = await this.requireAirlines().findById(flight.airlineId).select('status baggagePolicy');
    if (!airline || airline.status !== ProviderStatus.Active) {
      throw new ConflictException('Flights from inactive airlines cannot be booked');
    }
    const cabin = flight.cabins.find((item) => item._id.equals(input.cabinId));
    if (!cabin) throw new NotFoundException('Cabin not found');

    const baggage = cabin.extraBaggage ?? airline.baggagePolicy;
    const passengers = input.passengers.map((passenger) => ({
      firstName: passenger.firstName.trim(),
      lastName: passenger.lastName.trim(),
      email: passenger.email.trim().toLowerCase(),
      extraBags: passenger.extraBags,
    }));
    for (const [index, passenger] of passengers.entries()) {
      if (passenger.extraBags > 0 && !baggage) {
        throw new BadRequestException({ message: 'Extra baggage is not available for this cabin', field: `passengers.${index}.extraBags` });
      }
      if (baggage && passenger.extraBags > baggage.maxExtraBagsPerPassenger) {
        throw new BadRequestException({
          message: `Must be between 0 and ${baggage.maxExtraBagsPerPassenger}`,
          field: `passengers.${index}.extraBags`,
        });
      }
    }

    const configuredCurrency = await this.currency.getCurrency();
    if (cabin.currency !== configuredCurrency || (baggage && baggage.currency !== configuredCurrency)) {
      throw new ServiceUnavailableException('Flight prices do not match the configured platform currency');
    }
    const extraBags = passengers.reduce((total, passenger) => total + passenger.extraBags, 0);
    const totalValue = cabin.price * passengers.length + extraBags * (baggage?.extraBagPrice ?? 0);
    if (!Number.isSafeInteger(totalValue) || totalValue < 1) {
      throw new ServiceUnavailableException('The booking total is outside the supported money range');
    }

    const session = await bookings.db.startSession();
    let booking: HydratedDocument<FlightBooking> | undefined;
    const now = this.clock.now();
    try {
      await session.withTransaction(async () => {
        // Inventory and booking record commit together; a failed insert never leaves seats held.
        await this.inventory.reserveSeats(input.flightId, input.cabinId, passengers.length, session);
        const [created] = await bookings.create([{
          userId: new Types.ObjectId(userId),
          flightId: flight._id,
          cabinId: cabin._id,
          seats: passengers.length,
          passengers,
          status: FlightBookingStatus.PendingPayment,
          totalAmount: { value: totalValue, currency: configuredCurrency },
          holdExpiresAt: new Date(now.getTime() + PAYMENT_HOLD_MS),
          cancelledAt: null,
          expiredAt: null,
          closeReason: null,
        }], { session });
        booking = created;
      });
    } finally {
      await session.endSession();
    }
    if (!booking) throw new ServiceUnavailableException('Booking could not be created');
    return {
      id: booking._id.toString(),
      flightId: booking.flightId.toString(),
      cabinId: booking.cabinId.toString(),
      status: booking.status,
      seats: booking.seats,
      passengers: booking.passengers,
      totalAmount: booking.totalAmount,
      holdExpiresAt: booking.holdExpiresAt?.toISOString() ?? null,
    };
  }

  private requireBookings(): Model<FlightBooking> {
    if (!this.bookings) throw new ServiceUnavailableException('Flight bookings are unavailable because the database is not configured');
    return this.bookings;
  }
  private requireFlights(): Model<Flight> {
    if (!this.flights) throw new ServiceUnavailableException('Flight bookings are unavailable because the database is not configured');
    return this.flights;
  }
  private requireAirlines(): Model<Airline> {
    if (!this.airlines) throw new ServiceUnavailableException('Flight bookings are unavailable because the database is not configured');
    return this.airlines;
  }
}
