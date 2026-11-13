import { PipelineStage, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import type { CabinType } from './cabin-type';
import { AirlineSchema } from '../airlines/schemas/airline.schema';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';

const AIRLINES_COLLECTION: string = AirlineSchema.get('collection')!;
const FLIGHT_BOOKINGS_COLLECTION: string = FlightBookingSchema.get('collection')!;

/** A flight as produced by publicFlightStages. */
export interface PublicFlightRow {
  _id: Types.ObjectId;
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: Date;
  arrivalTime: Date;
  airline: { _id: Types.ObjectId; name: string; code: string; logo?: { url?: string } };
  cabins: {
    _id: Types.ObjectId;
    type: CabinType;
    price: number;
    currency: string;
    freeBaggageAllowance: number;
    maxBaggageWeightKg: number;
    availableSeats: number;
  }[];
}

/**
 * Aggregation stages shared by public flight search (FLT-11/12/15) and flight details (FLT-17). Run them after a
 * $match that includes bookableFlightFilter(now). They drop flights of deactivated airlines (airlines without a
 * status are legacy records and count as Active, ACC-15), attach `airline { _id, name, code, logo.url }`, and
 * project every cabin with its public fields plus `availableSeats`.
 *
 * Availability uses the authoritative FLT-22 cabin counters (totalSeats - bookedSeats - heldSeats, as in
 * reserveSeats()). Holds whose 10-minute window has passed but which FLT-22 has not yet released are still in
 * heldSeats, so their seats (Pending Payment bookings with holdExpiresAt <= now) are discounted; once FLT-22
 * releases expired holds this correction is zero. availableSeats never goes below 0.
 */
export function publicFlightStages(now: Date): PipelineStage[] {
  const expiredSeatsInCabin = {
    $sum: {
      $map: {
        input: { $filter: { input: '$expiredHolds', as: 'hold', cond: { $eq: ['$$hold._id', '$$cabin._id'] } } },
        as: 'hold',
        in: '$$hold.seats',
      },
    },
  };
  const activeHeldSeats = { $max: [0, { $subtract: [{ $ifNull: ['$$cabin.heldSeats', 0] }, expiredSeatsInCabin] }] };

  return [
    {
      $lookup: {
        from: AIRLINES_COLLECTION,
        localField: 'airlineId',
        foreignField: '_id',
        pipeline: [{ $match: { status: { $ne: ProviderStatus.Deactivated } } }, { $project: { name: 1, code: 1, 'logo.url': 1 } }],
        as: 'airline',
      },
    },
    { $unwind: '$airline' },
    {
      $lookup: {
        from: FLIGHT_BOOKINGS_COLLECTION,
        localField: '_id',
        foreignField: 'flightId',
        pipeline: [
          { $match: { status: FlightBookingStatus.PendingPayment, holdExpiresAt: { $lte: now } } },
          { $group: { _id: '$cabinId', seats: { $sum: '$seats' } } },
        ],
        as: 'expiredHolds',
      },
    },
    {
      $project: {
        flightNumber: 1,
        departureAirport: 1,
        arrivalAirport: 1,
        departureTime: 1,
        arrivalTime: 1,
        airline: 1,
        cabins: {
          $map: {
            input: '$cabins',
            as: 'cabin',
            in: {
              _id: '$$cabin._id',
              type: '$$cabin.type',
              price: '$$cabin.price',
              currency: '$$cabin.currency',
              freeBaggageAllowance: '$$cabin.freeBaggageAllowance',
              maxBaggageWeightKg: '$$cabin.maxBaggageWeightKg',
              availableSeats: {
                $max: [
                  0,
                  {
                    $subtract: [
                      '$$cabin.totalSeats',
                      { $add: [{ $ifNull: ['$$cabin.bookedSeats', 0] }, activeHeldSeats] },
                    ],
                  },
                ],
              },
            },
          },
        },
      },
    },
  ];
}
