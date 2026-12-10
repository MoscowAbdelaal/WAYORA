import { InjectModel } from '@nestjs/mongoose';
import { Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import type { Model, PipelineStage } from 'mongoose';
import type { AdminBookingFilters, AdminBookingReadRepository, AdminBookingRecord } from '../admin/booking-read-repository';
import { FlightBooking } from './schemas/flight-booking.schema';

interface FlightBookingAdminRow {
  bookingReference: string;
  user: AdminBookingRecord['user'];
  provider: AdminBookingRecord['provider'];
  dates: AdminBookingRecord['dates'];
  amount: AdminBookingRecord['amount'];
  status: string;
}

/** Read-only ACC-17 projection over the authoritative flight booking collection. */
@Injectable()
export class FlightBookingAdminReadAdapter implements AdminBookingReadRepository {
  constructor(
    @Optional() @InjectModel(FlightBooking.name) private readonly bookings?: Model<FlightBooking>,
  ) {}

  async count(filters: AdminBookingFilters): Promise<number> {
    const rows = await this.requireBookings().aggregate<{ total: number }>([
      ...bookingStages(filters),
      { $count: 'total' },
    ]).exec();
    return rows[0]?.total ?? 0;
  }

  async list(filters: AdminBookingFilters, options: { skip: number; limit: number }): Promise<AdminBookingRecord[]> {
    const rows = await this.requireBookings().aggregate<FlightBookingAdminRow>([
      ...bookingStages(filters),
      { $sort: { 'dates.startDate': -1, bookingReference: 1 } },
      { $skip: options.skip },
      { $limit: options.limit },
      { $set: { airlineId: { $arrayElemAt: ['$outboundFlight.airlineId', 0] } } },
      {
        $lookup: {
          from: 'users',
          localField: 'userId',
          foreignField: '_id',
          pipeline: [{ $project: { _id: 0, name: 1 } }],
          as: 'bookingUser',
        },
      },
      {
        $lookup: {
          from: 'airlines',
          localField: 'airlineId',
          foreignField: '_id',
          pipeline: [{ $project: { _id: 0, name: 1 } }],
          as: 'bookingProvider',
        },
      },
      {
        $project: {
          _id: 0,
          bookingReference: { $ifNull: ['$bookingReference', { $toString: '$_id' }] },
          user: {
            id: { $toString: '$userId' },
            name: { $ifNull: [{ $arrayElemAt: ['$bookingUser.name', 0] }, 'Unavailable user'] },
          },
          provider: {
            id: { $toString: '$airlineId' },
            name: { $ifNull: [{ $arrayElemAt: ['$bookingProvider.name', 0] }, 'Unavailable airline'] },
          },
          dates: { startDate: '$serviceStart', endDate: '$serviceEnd' },
          amount: '$totalAmount',
          status: 1,
        },
      },
    ]).exec();
    return rows;
  }

  private requireBookings(): Model<FlightBooking> {
    if (!this.bookings) {
      throw new ServiceUnavailableException('Flight booking storage is unavailable because the database is not configured');
    }
    return this.bookings;
  }
}

function bookingStages(filters: AdminBookingFilters): PipelineStage[] {
  const statusMatch: PipelineStage.Match = { $match: filters.status ? { status: filters.status } : {} };
  const outboundDeparture = { $arrayElemAt: ['$outboundFlight.departureTime', 0] };
  const returnDeparture = { $ifNull: [{ $arrayElemAt: ['$returnFlight.departureTime', 0] }, outboundDeparture] };
  const outboundArrival = { $arrayElemAt: ['$outboundFlight.arrivalTime', 0] };
  const returnArrival = { $ifNull: [{ $arrayElemAt: ['$returnFlight.arrivalTime', 0] }, outboundArrival] };
  const stages: PipelineStage[] = [
    statusMatch,
    {
      $lookup: {
        from: 'flights',
        localField: 'flightId',
        foreignField: '_id',
        as: 'outboundFlight',
      },
    },
    {
      $lookup: {
        from: 'flights',
        localField: 'returnFlightId',
        foreignField: '_id',
        as: 'returnFlight',
      },
    },
    {
      $set: {
        serviceStart: { $min: [outboundDeparture, returnDeparture] },
        serviceEnd: { $max: [outboundArrival, returnArrival] },
      },
    },
  ];
  const dateMatch: Record<string, { $gte?: Date; $lte?: Date }> = {};
  if (filters.dateFrom) dateMatch.serviceEnd = { $gte: filters.dateFrom };
  if (filters.dateTo) dateMatch.serviceStart = { $lte: filters.dateTo };
  if (Object.keys(dateMatch).length) stages.push({ $match: dateMatch } as PipelineStage.Match);
  return stages;
}
