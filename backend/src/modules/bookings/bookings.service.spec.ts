import { ConflictException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import { Flight } from '../flights/schemas/flight.schema';
import { FlightStatus } from '../flights/flight-status';
import { Booking } from './schemas/booking.schema';
import { BookingsService } from './bookings.service';
import { BookingStatus } from './booking-status';

describe('BookingsService', () => {
  let service: BookingsService;
  let bookings: {
    create: jest.Mock;
    find: jest.Mock;
  };
  let flights: {
    findById: jest.Mock;
  };
  const flightId = new Types.ObjectId();
  const userId = new Types.ObjectId().toString();
  const futureDeparture = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const futureArrival = new Date(futureDeparture.getTime() + 4 * 60 * 60 * 1000);

  const flightRecord = {
    _id: flightId,
    flightNumber: 'MS985',
    airlineId: new Types.ObjectId(),
    departureAirport: 'CAI',
    arrivalAirport: 'LHR',
    departureTime: futureDeparture,
    arrivalTime: futureArrival,
    status: FlightStatus.Scheduled,
  };

  beforeEach(() => {
    bookings = {
      create: jest.fn(),
      find: jest.fn(),
    };
    flights = {
      findById: jest.fn().mockReturnValue({
        select: jest.fn().mockReturnValue({
          lean: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue(flightRecord),
          }),
        }),
      }),
    };
    service = new BookingsService(
      bookings as unknown as Model<Booking>,
      flights as unknown as Model<Flight>,
    );
  });

  it('creates a pending-payment reservation for a scheduled future flight', async () => {
    const createdAt = new Date();
    const created = {
      _id: new Types.ObjectId(),
      bookingReference: 'WYR-7F31A9C2D4',
      userId: new Types.ObjectId(userId),
      flightId,
      flightNumber: flightRecord.flightNumber,
      airlineId: flightRecord.airlineId,
      departureAirport: flightRecord.departureAirport,
      arrivalAirport: flightRecord.arrivalAirport,
      departureTime: futureDeparture,
      arrivalTime: futureArrival,
      passengerCount: 2,
      status: BookingStatus.PendingPayment,
      createdAt,
    };
    bookings.create.mockResolvedValue(created);

    const result = await service.create(userId, {
      flightId: flightId.toString(),
      passengerCount: 2,
    });

    expect(bookings.create).toHaveBeenCalledWith(expect.objectContaining({
      userId: new Types.ObjectId(userId),
      flightId,
      passengerCount: 2,
      status: BookingStatus.PendingPayment,
    }));
    expect(result.bookingReference).toMatch(/^WYR-[A-F0-9]{16}$/);
    expect(result.status).toBe(BookingStatus.PendingPayment);
    expect(result.flightNumber).toBe('MS985');
  });

  it('rejects a flight that does not exist', async () => {
    flights.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
      }),
    });

    await expect(service.create(userId, {
      flightId: flightId.toString(),
      passengerCount: 1,
    })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects flights that are not scheduled', async () => {
    flights.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({ ...flightRecord, status: FlightStatus.Cancelled }),
        }),
      }),
    });

    await expect(service.create(userId, {
      flightId: flightId.toString(),
      passengerCount: 1,
    })).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects flights that have already departed', async () => {
    flights.findById.mockReturnValue({
      select: jest.fn().mockReturnValue({
        lean: jest.fn().mockReturnValue({
          exec: jest.fn().mockResolvedValue({
            ...flightRecord,
            departureTime: new Date(Date.now() - 60_000),
          }),
        }),
      }),
    });

    await expect(service.create(userId, {
      flightId: flightId.toString(),
      passengerCount: 1,
    })).rejects.toBeInstanceOf(ConflictException);
  });

  it('returns only the authenticated user’s bookings', async () => {
    const records = [{
      _id: new Types.ObjectId(),
      bookingReference: 'WYR-7F31A9C2D4',
      userId: new Types.ObjectId(userId),
      flightId,
      flightNumber: 'MS985',
      airlineId: flightRecord.airlineId,
      departureAirport: 'CAI',
      arrivalAirport: 'LHR',
      departureTime: futureDeparture,
      arrivalTime: futureArrival,
      passengerCount: 1,
      status: BookingStatus.PendingPayment,
      createdAt: new Date(),
    }];
    bookings.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue(records) }),
    });

    const result = await service.listMine(userId);

    expect(bookings.find).toHaveBeenCalledWith({ userId: new Types.ObjectId(userId) });
    expect(result).toHaveLength(1);
    expect(result[0].bookingReference).toBe('WYR-7F31A9C2D4');
  });

  it('returns an empty array when the user has no bookings', async () => {
    bookings.find.mockReturnValue({
      sort: jest.fn().mockReturnValue({ exec: jest.fn().mockResolvedValue([]) }),
    });

    await expect(service.listMine(userId)).resolves.toEqual([]);
  });

  it('fails safely when booking persistence is unavailable', async () => {
    const serviceWithoutModels = new BookingsService();

    await expect(serviceWithoutModels.listMine(userId)).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
