import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ExtraBaggagePolicy } from '../airlines/schemas/extra-baggage-policy.schema';
import type { CreateFlightBookingPassengerDto } from './dto/create-flight-booking.dto';

export interface BookingPriceSegment {
  cabinPrice: number;
  cabinCurrency: string;
  baggagePolicy: ExtraBaggagePolicy | null | undefined;
}

export interface PassengerBookingData {
  firstName: string;
  lastName: string;
  email: string;
  extraBags: number;
}

export interface BookingPriceBreakdown {
  fareBySegment: number[];
  baggageByPassenger: number[];
  baggageBySegment: number[];
  total: { value: number; currency: string };
}

export function normalizePassengers(
  passengers: CreateFlightBookingPassengerDto[],
): PassengerBookingData[] {
  return passengers.map((passenger) => ({
    firstName: passenger.firstName.trim(),
    lastName: passenger.lastName.trim(),
    email: passenger.email.trim().toLowerCase(),
    extraBags: passenger.extraBags,
  }));
}

/** Shared by the booking write and the non-reserving FLT-21 quote so displayed amounts cannot drift. */
export function calculateBookingPrice(
  passengers: PassengerBookingData[],
  segments: BookingPriceSegment[],
  configuredCurrency: string,
): BookingPriceBreakdown {
  for (const segment of segments) {
    if (
      segment.cabinCurrency !== configuredCurrency ||
      (segment.baggagePolicy &&
        segment.baggagePolicy.currency !== configuredCurrency)
    ) {
      throw new ServiceUnavailableException(
        'Flight prices do not match the configured platform currency',
      );
    }
  }

  const baggageByPassenger = passengers.map((passenger, index) => {
    let price = 0;
    for (const segment of segments) {
      validateExtraBags(passenger, segment.baggagePolicy, index);
      price +=
        passenger.extraBags * (segment.baggagePolicy?.extraBagPrice ?? 0);
      if (!Number.isSafeInteger(price)) throw unsupportedMoney();
    }
    return price;
  });
  const fareBySegment = segments.map(
    (segment) => segment.cabinPrice * passengers.length,
  );
  const baggageBySegment = segments.map((segment) =>
    passengers.reduce(
      (total, passenger) =>
        total +
        passenger.extraBags * (segment.baggagePolicy?.extraBagPrice ?? 0),
      0,
    ),
  );
  const totalValue =
    fareBySegment.reduce((total, fare) => total + fare, 0) +
    baggageByPassenger.reduce((total, amount) => total + amount, 0);
  if (!Number.isSafeInteger(totalValue) || totalValue < 1)
    throw unsupportedMoney();

  return {
    fareBySegment,
    baggageByPassenger,
    baggageBySegment,
    total: { value: totalValue, currency: configuredCurrency },
  };
}

function validateExtraBags(
  passenger: PassengerBookingData,
  baggage: BookingPriceSegment['baggagePolicy'],
  index: number,
): void {
  if (passenger.extraBags > 0 && !baggage) {
    throw new BadRequestException({
      message: 'Extra baggage is not available for this cabin',
      field: `passengers.${index}.extraBags`,
    });
  }
  if (baggage && passenger.extraBags > baggage.maxExtraBagsPerPassenger) {
    throw new BadRequestException({
      message: `Must be between 0 and ${baggage.maxExtraBagsPerPassenger}`,
      field: `passengers.${index}.extraBags`,
    });
  }
}

function unsupportedMoney(): ServiceUnavailableException {
  return new ServiceUnavailableException(
    'The booking total is outside the supported money range',
  );
}
