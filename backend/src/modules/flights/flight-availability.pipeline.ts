import { PipelineStage, Types } from 'mongoose';
import { ProviderStatus } from '../../common/provider-status';
import type { CabinType } from './cabin-type';
import { bookableFlightFilter } from './flight-status';
import { AirlineSchema } from '../airlines/schemas/airline.schema';
import { FlightBookingStatus } from '../flight-bookings/flight-booking-status';
import { FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';

const AIRLINES_COLLECTION: string = AirlineSchema.get('collection')!;
const FLIGHT_BOOKINGS_COLLECTION: string =
  FlightBookingSchema.get('collection')!;

/** A flight as produced by publicFlightStages. */
export interface PublicFlightRow {
  _id: Types.ObjectId;
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: Date;
  arrivalTime: Date;
  airline: {
    _id: Types.ObjectId;
    name: string;
    code: string;
    logo?: { url?: string };
  };
  cabins: {
    _id: Types.ObjectId;
    type: CabinType;
    price: number;
    currency: string;
    freeBaggageAllowance: number;
    maxBaggageWeightKg: number;
    /** Configured seat count; internal (used for FLT-28 seat layouts), never exposed by search or details. */
    totalSeats: number;
    availableSeats: number;
  }[];
}

/**
 * FLT-22 seats remaining, shared by public search/details and the airline booking list (FLT-29). Run
 * expiredHoldsStage(now) on a flights pipeline, then use cabinSeatsRemaining() inside a `$map` over `$cabins`
 * with `as: 'cabin'`:
 *   seats remaining = totalSeats - bookedSeats - active heldSeats (never below 0),
 * where active heldSeats discounts holds whose 10-minute window has passed but which FLT-22 has not released yet
 * (Pending Payment bookings with holdExpiresAt <= now, on either segment of a round trip). Cancelled bookings
 * already released their seats from bookedSeats/heldSeats.
 */
export function expiredHoldsStage(now: Date): PipelineStage.Lookup {
  return {
    $lookup: {
      from: FLIGHT_BOOKINGS_COLLECTION,
      let: { flightId: '$_id' },
      pipeline: [
        {
          $match: {
            status: FlightBookingStatus.PendingPayment,
            holdExpiresAt: { $lte: now },
            $expr: {
              $or: [
                { $eq: ['$flightId', '$$flightId'] },
                { $eq: ['$returnFlightId', '$$flightId'] },
              ],
            },
          },
        },
        {
          $project: {
            cabinId: {
              $cond: [
                { $eq: ['$flightId', '$$flightId'] },
                '$cabinId',
                '$returnCabinId',
              ],
            },
            seats: 1,
          },
        },
        { $group: { _id: '$cabinId', seats: { $sum: '$seats' } } },
      ],
      as: 'expiredHolds',
    },
  };
}

/** Active held seats of `$$cabin` (heldSeats minus expired, unreleased holds); needs expiredHoldsStage(now). */
export function cabinActiveHeldSeats() {
  const expiredSeatsInCabin = {
    $sum: {
      $map: {
        input: {
          $filter: {
            input: '$expiredHolds',
            as: 'hold',
            cond: { $eq: ['$$hold._id', '$$cabin._id'] },
          },
        },
        as: 'hold',
        in: '$$hold.seats',
      },
    },
  };
  return {
    $max: [
      0,
      {
        $subtract: [{ $ifNull: ['$$cabin.heldSeats', 0] }, expiredSeatsInCabin],
      },
    ],
  };
}

/** Seats remaining in `$$cabin`: totalSeats - bookedSeats - active heldSeats, never below 0. */
export function cabinSeatsRemaining() {
  return {
    $max: [
      0,
      {
        $subtract: [
          '$$cabin.totalSeats',
          {
            $add: [
              { $ifNull: ['$$cabin.bookedSeats', 0] },
              cabinActiveHeldSeats(),
            ],
          },
        ],
      },
    ],
  };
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
  return [
    {
      $lookup: {
        from: AIRLINES_COLLECTION,
        localField: 'airlineId',
        foreignField: '_id',
        pipeline: [
          { $match: { status: { $ne: ProviderStatus.Deactivated } } },
          { $project: { name: 1, code: 1, 'logo.url': 1 } },
        ],
        as: 'airline',
      },
    },
    { $unwind: '$airline' },
    expiredHoldsStage(now),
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
              totalSeats: '$$cabin.totalSeats',
              availableSeats: cabinSeatsRemaining(),
            },
          },
        },
      },
    },
  ];
}

/** A publicly visible flight by ID (FLT-17 details, FLT-28 seat map): bookable now and of an active airline. */
export function publicFlightByIdStages(
  flightId: Types.ObjectId,
  now: Date,
): PipelineStage[] {
  return [
    { $match: { _id: flightId, ...bookableFlightFilter(now) } },
    ...publicFlightStages(now),
  ];
}

/**
 * Bookings whose passengers may hold and select seats at `now` (FLT-28): Confirmed, or Pending Payment with an
 * unexpired (or unset) hold. Expired holds count as released even before FLT-22 marks them Expired.
 */
export function activeSeatBookingFilter(now: Date) {
  return {
    $or: [
      { status: FlightBookingStatus.Confirmed },
      {
        status: FlightBookingStatus.PendingPayment,
        $or: [{ holdExpiresAt: null }, { holdExpiresAt: { $gt: now } }],
      },
    ],
  };
}

/**
 * Stages to run on flight_seat_assignments that keep only assignments still holding their seat (FLT-28):
 * the booking is Confirmed, or Pending Payment with a hold that has not expired (a missing expiry counts as
 * unexpired). Assignments of Expired, Cancelled or Completed bookings, or of expired holds that FLT-22 has not
 * processed yet, release their seat without anyone having to delete them.
 */
export function activeSeatAssignmentStages(now: Date): PipelineStage[] {
  return [
    {
      $lookup: {
        from: FLIGHT_BOOKINGS_COLLECTION,
        localField: 'bookingId',
        foreignField: '_id',
        pipeline: [
          { $match: activeSeatBookingFilter(now) },
          { $project: { _id: 1 } },
        ],
        as: 'activeBooking',
      },
    },
    { $match: { 'activeBooking.0': { $exists: true } } },
    { $project: { activeBooking: 0 } },
  ];
}
