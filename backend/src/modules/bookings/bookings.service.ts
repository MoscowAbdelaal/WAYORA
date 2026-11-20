import {
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomBytes } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { Flight } from '../flights/schemas/flight.schema';
import { FlightStatus } from '../flights/flight-status';
import { CreateBookingDto } from './dto/create-booking.dto';
import { BookingResponseDto } from './dto/booking-response.dto';
import { Booking } from './schemas/booking.schema';
import { BookingStatus } from './booking-status';

interface FlightForBooking {
  _id: Types.ObjectId;
  flightNumber: string;
  airlineId: Types.ObjectId;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: Date;
  arrivalTime: Date;
  status: FlightStatus;
}

@Injectable()
export class BookingsService {
  constructor(
    @Optional() @InjectModel(Booking.name) private readonly bookings?: Model<Booking>,
    @Optional() @InjectModel(Flight.name) private readonly flights?: Model<Flight>,
  ) {}

  async create(userId: string, input: CreateBookingDto): Promise<BookingResponseDto> {
    const bookings = this.requireBookings();
    const flights = this.requireFlights();

    if (!Types.ObjectId.isValid(input.flightId)) {
      throw new NotFoundException('Flight not found');
    }

    const flight = await flights
      .findById(input.flightId)
      .select('flightNumber airlineId departureAirport arrivalAirport departureTime arrivalTime status')
      .lean<FlightForBooking>()
      .exec();

    if (!flight) throw new NotFoundException('Flight not found');
    if (flight.status !== FlightStatus.Scheduled) {
      throw new ConflictException('Only scheduled flights can be booked');
    }
    if (!(flight.departureTime instanceof Date) || flight.departureTime.getTime() <= Date.now()) {
      throw new ConflictException('This flight is no longer available for booking');
    }

    const bookingRecord = {
      bookingReference: createBookingReference(),
      userId: new Types.ObjectId(userId),
      flightId: flight._id,
      flightNumber: flight.flightNumber,
      airlineId: flight.airlineId,
      departureAirport: flight.departureAirport,
      arrivalAirport: flight.arrivalAirport,
      departureTime: flight.departureTime,
      arrivalTime: flight.arrivalTime,
      passengerCount: input.passengerCount,
      status: BookingStatus.PendingPayment,
    };

    try {
      const booking = await bookings.create(bookingRecord);
      return toBookingResponse(booking);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictException('A booking reference collision occurred; please retry');
      }
      throw error;
    }
  }

  async listMine(userId: string): Promise<BookingResponseDto[]> {
    const bookings = this.requireBookings();
    const records = await bookings
      .find({ userId: new Types.ObjectId(userId) })
      .sort({ createdAt: -1, _id: -1 })
      .exec();
    return records.map(toBookingResponse);
  }

  private requireBookings(): Model<Booking> {
    if (!this.bookings) {
      throw new ServiceUnavailableException('Booking storage is unavailable');
    }
    return this.bookings;
  }

  private requireFlights(): Model<Flight> {
    if (!this.flights) {
      throw new ServiceUnavailableException('Flight data is unavailable');
    }
    return this.flights;
  }
}

function createBookingReference(): string {
  return `WYR-${randomBytes(8).toString('hex').toUpperCase()}`;
}

function toBookingResponse(booking: Booking): BookingResponseDto {
  const value = booking as Booking & { _id: Types.ObjectId; createdAt: Date };
  return {
    id: value._id.toString(),
    bookingReference: value.bookingReference,
    flightId: value.flightId.toString(),
    flightNumber: value.flightNumber,
    airlineId: value.airlineId.toString(),
    departureAirport: value.departureAirport,
    arrivalAirport: value.arrivalAirport,
    departureTime: value.departureTime.toISOString(),
    arrivalTime: value.arrivalTime.toISOString(),
    passengerCount: value.passengerCount,
    status: value.status,
    createdAt: value.createdAt.toISOString(),
  };
}

function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}
