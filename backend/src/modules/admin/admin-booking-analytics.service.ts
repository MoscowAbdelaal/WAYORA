import {
  BadRequestException,
  Injectable,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model, PipelineStage, Types } from 'mongoose';
import { PlatformCurrencyService } from '../../common/currency/platform-currency.service';
import { AirlineSchema } from '../airlines/schemas/airline.schema';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { FlightSchema } from '../flights/schemas/flight.schema';
import { HotelReservationSchema } from '../hotel-bookings/schemas/hotel-reservation.schema';
import { HotelSchema } from '../hotels/schemas/hotel.schema';
import { RefundStatus } from '../payments/refund-status';
import {
  PaymentSchema,
  PaymentStatus,
} from '../payments/schemas/payment.schema';
import { RefundSchema } from '../payments/schemas/refund.schema';
import { AdminBookingType } from './booking-read-repository';
import type {
  AdminBookingAnalyticsQueryDto,
  AdminBookingAnalyticsResponseDto,
} from './dto/admin-booking-analytics.dto';

interface ProviderAggregate {
  _id: Types.ObjectId | null;
  bookingType: AdminBookingType;
  providerName: string | null;
  bookingCount: number;
  netRevenue: Types.Decimal128;
  hasCurrencyMismatch: boolean;
}

@Injectable()
export class AdminBookingAnalyticsService {
  constructor(
    private readonly platformCurrency: PlatformCurrencyService,
    @Optional()
    @InjectModel(FlightBooking.name)
    private readonly bookings?: Model<FlightBooking>,
  ) {}

  async getAnalytics(
    period: AdminBookingAnalyticsQueryDto,
  ): Promise<AdminBookingAnalyticsResponseDto> {
    const start = new Date(period.dateFrom);
    const end = new Date(period.dateTo);
    if (start > end) {
      throw new BadRequestException('dateFrom must be on or before dateTo');
    }
    end.setUTCDate(end.getUTCDate() + 1);

    if (!this.bookings) {
      throw new ServiceUnavailableException(
        'Booking analytics storage is unavailable',
      );
    }
    const currency = await this.platformCurrency.getCurrency();
    const createdDuringPeriod: PipelineStage.Match = {
      $match: { createdAt: { $gte: start, $lt: end } },
    };
    const rows = await this.bookings
      .aggregate<ProviderAggregate>([
        createdDuringPeriod,
        {
          $lookup: {
            from: FlightSchema.get('collection')!,
            localField: 'flightId',
            foreignField: '_id',
            as: 'outboundFlight',
          },
        },
        { $set: { providerId: { $first: '$outboundFlight.airlineId' } } },
        ...aggregateByProvider(
          AdminBookingType.Flight,
          AirlineSchema.get('collection')!,
          currency,
        ),
        {
          $unionWith: {
            coll: HotelReservationSchema.get('collection')!,
            pipeline: [
              createdDuringPeriod,
              { $set: { providerId: '$hotelId' } },
              ...aggregateByProvider(
                AdminBookingType.Hotel,
                HotelSchema.get('collection')!,
                currency,
              ),
            ],
          },
        },
        { $sort: { bookingType: 1, providerName: 1, _id: 1 } },
      ])
      .exec();

    const providers = rows.map((row) => {
      if (!row._id) {
        throw new ServiceUnavailableException(
          'A booking is missing its provider association',
        );
      }
      if (row.hasCurrencyMismatch) {
        throw new ServiceUnavailableException(
          'Stored transaction currency does not match the configured platform currency',
        );
      }
      const value = Number(row.netRevenue.toString());
      if (!Number.isSafeInteger(value)) {
        throw new ServiceUnavailableException(
          'Analytics revenue exceeds the supported amount range',
        );
      }
      return {
        bookingType: row.bookingType,
        providerId: row._id.toHexString(),
        providerName: row.providerName,
        bookingCount: row.bookingCount,
        revenue: { value, currency },
      };
    });

    return { period, providers };
  }
}

function aggregateByProvider(
  bookingType: AdminBookingType,
  providerCollection: string,
  currency: string,
): Exclude<PipelineStage, PipelineStage.Out | PipelineStage.Merge>[] {
  return [
    {
      $lookup: {
        from: PaymentSchema.get('collection')!,
        localField: '_id',
        foreignField: 'bookingId',
        pipeline: [
          { $match: { bookingType, status: PaymentStatus.Succeeded } },
          { $project: { _id: 0, amount: 1, currency: 1 } },
        ],
        as: 'payments',
      },
    },
    {
      $lookup: {
        from: RefundSchema.get('collection')!,
        localField: '_id',
        foreignField: 'bookingId',
        pipeline: [
          { $match: { bookingType, status: RefundStatus.Refunded } },
          { $project: { _id: 0, amount: 1 } },
        ],
        as: 'refunds',
      },
    },
    {
      $set: {
        payment: { $first: '$payments' },
        refund: { $first: '$refunds' },
      },
    },
    {
      $group: {
        _id: '$providerId',
        bookingCount: { $sum: 1 },
        netRevenue: {
          $sum: {
            $cond: [
              { $gt: [{ $size: '$payments' }, 0] },
              {
                // Sum exact integer minor units, including totals that exceed the JavaScript safe integer range.
                $subtract: [
                  { $toDecimal: { $toLong: '$payment.amount' } },
                  {
                    $toDecimal: {
                      $toLong: { $ifNull: ['$refund.amount.value', 0] },
                    },
                  },
                ],
              },
              { $toDecimal: 0 },
            ],
          },
        },
        hasCurrencyMismatch: {
          $max: {
            $and: [
              { $gt: [{ $size: '$payments' }, 0] },
              {
                $or: [
                  { $ne: ['$payment.currency', currency] },
                  {
                    $and: [
                      { $gt: [{ $size: '$refunds' }, 0] },
                      { $ne: ['$refund.amount.currency', currency] },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
    },
    {
      $lookup: {
        from: providerCollection,
        localField: '_id',
        foreignField: '_id',
        as: 'provider',
      },
    },
    {
      $project: {
        bookingType: { $literal: bookingType },
        providerName: { $ifNull: [{ $first: '$provider.name' }, null] },
        bookingCount: 1,
        netRevenue: 1,
        hasCurrencyMismatch: 1,
      },
    },
  ];
}
