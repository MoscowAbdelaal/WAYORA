import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

export const AIRPORT_CODE_PATTERN = /^[A-Z]{3}$/;

/** Trims and uppercases a submitted airport code so it can be matched against seeded `iata_code` values. */
export function normalizeAirportCode(value: string): string {
  return value.trim().toUpperCase();
}

/**
 * DTO-level airport reference check for flight creation (FLT-03) and flight search (FLT-11).
 * It normalizes the value and rejects anything that is not a three-letter code; membership in the
 * seeded airport list must then be confirmed with `AirportReferenceService.requireAirports()`.
 */
export function IsAirportCode(): PropertyDecorator {
  return applyDecorators(
    Transform(({ value }) => (typeof value === 'string' ? normalizeAirportCode(value) : value)),
    IsString(),
    Matches(AIRPORT_CODE_PATTERN, { message: '$property must be a three-letter IATA airport code' }),
  );
}
