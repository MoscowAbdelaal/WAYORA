import { DateTime } from 'luxon';
import type { FieldError } from './flights.service';

/**
 * FLT-12(b) passenger types, shared so that every flow (FLT-19 booking, FLT-21 summary, FLT-22 holds, pricing) applies
 * the same rules. Workbook FLT-12(b): "passenger types adult (12+), child (2-11) and infant (<2): adults and children
 * pay the cabin fare and occupy a seat, infants pay 10% of the fare and occupy no seat, each booking needs at least
 * one adult and no more infants than adults, and the type is validated against the date of birth (FLT-19)".
 *
 * Team decisions where the workbook is silent:
 * - Age is measured on the outbound flight's departure date, local to its departure airport (`departureLocalDate`).
 *   One type applies to the whole booking, so a round trip never changes a passenger's type or price between legs.
 * - Age is in completed years. A 29 February birthday is completed on 1 March in non-leap years.
 * - The infant fare is 10% of the cabin fare in whole minor units, rounded half up (45055 -> 4506).
 */
export enum PassengerType {
  Adult = 'adult',
  Child = 'child',
  Infant = 'infant',
}

/** Youngest age (completed years) of each type: infant < 2, child 2-11, adult 12+. */
export const PASSENGER_TYPE_MIN_AGE = { [PassengerType.Infant]: 0, [PassengerType.Child]: 2, [PassengerType.Adult]: 12 } as const;

/** Infants pay this percentage of the cabin fare. */
export const INFANT_FARE_PERCENT = 10;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Completed years from `dateOfBirth` to `onDate` (both `YYYY-MM-DD`); null if either is not a real calendar date. */
export function ageOn(dateOfBirth: string, onDate: string): number | null {
  const birth = calendarDate(dateOfBirth);
  const on = calendarDate(onDate);
  if (!birth || !on) return null;
  // Compare (month, day) directly instead of adding years, so a 29 February birthday counts from 1 March.
  const birthdayPassed = on.month > birth.month || (on.month === birth.month && on.day >= birth.day);
  return on.year - birth.year - (birthdayPassed ? 0 : 1);
}

/** The passenger type for an age in completed years. */
export function passengerTypeForAge(age: number): PassengerType {
  if (age >= PASSENGER_TYPE_MIN_AGE[PassengerType.Adult]) return PassengerType.Adult;
  if (age >= PASSENGER_TYPE_MIN_AGE[PassengerType.Child]) return PassengerType.Child;
  return PassengerType.Infant;
}

/** Adults and children occupy a seat; infants do not. */
export function occupiesSeat(type: PassengerType): boolean {
  return type !== PassengerType.Infant;
}

/** Seats a booking needs on each segment: its adults and children. This is the count search and holds use. */
export function seatsRequired(types: readonly PassengerType[]): number {
  return types.filter(occupiesSeat).length;
}

/** Fare for one passenger, in whole minor units: the cabin fare, or 10% of it (half up) for an infant. */
export function passengerFare(type: PassengerType, cabinFare: number): number {
  if (!Number.isSafeInteger(cabinFare) || cabinFare < 0) {
    throw new RangeError('cabinFare must be a whole, non-negative number of minor units');
  }
  if (type !== PassengerType.Infant) return cabinFare;
  // Integer arithmetic: fare * 10 / 100 = fare / 10, rounded half up.
  return Math.floor((cabinFare * INFANT_FARE_PERCENT + 50) / 100);
}

export interface PassengerTypeInput {
  /** `YYYY-MM-DD`. */
  dateOfBirth: string;
  /** The type chosen during booking, if the flow asks for one; it must match the date of birth. */
  type?: PassengerType;
}

export interface PassengerTypeResult {
  /** One type per passenger, in input order; empty when `errors` is not empty. */
  types: PassengerType[];
  /** Field-level errors (GEN-02), with fields such as `passengers.1.dateOfBirth`; empty when valid. */
  errors: FieldError[];
}

/**
 * Classifies every passenger of one booking and checks the FLT-12(b) rules: each date of birth is a real date that
 * is not after `today` (the booking date) or the departure date; a declared type matches the date of birth; at least
 * one adult; no more infants than adults. `departureLocalDate` is the OUTBOUND flight's local departure date.
 * Returns errors instead of throwing so callers can merge them with their own field errors.
 */
export function classifyPassengers(
  passengers: readonly PassengerTypeInput[],
  departureLocalDate: string,
  today: string,
  field = 'passengers',
): PassengerTypeResult {
  if (!calendarDate(departureLocalDate) || !calendarDate(today)) {
    throw new RangeError('departureLocalDate and today must be YYYY-MM-DD calendar dates');
  }
  const errors: FieldError[] = [];
  const types: PassengerType[] = [];

  passengers.forEach((passenger, index) => {
    const dobField = `${field}.${index}.dateOfBirth`;
    const age = ageOn(passenger.dateOfBirth, departureLocalDate);
    if (age === null) {
      errors.push({ field: dobField, messages: ['dateOfBirth must be a valid date in the format YYYY-MM-DD'] });
      return;
    }
    if (passenger.dateOfBirth > today || age < 0) {
      errors.push({ field: dobField, messages: ['dateOfBirth cannot be in the future'] });
      return;
    }
    const type = passengerTypeForAge(age);
    if (passenger.type !== undefined && passenger.type !== type) {
      errors.push({
        field: `${field}.${index}.type`,
        messages: [`type ${passenger.type} does not match the date of birth: the passenger is ${describe(type)} on the departure date (${departureLocalDate})`],
      });
      return;
    }
    types.push(type);
  });
  if (errors.length > 0) return { types: [], errors };

  const adults = types.filter((type) => type === PassengerType.Adult).length;
  const infants = types.filter((type) => type === PassengerType.Infant).length;
  if (adults === 0) {
    errors.push({ field, messages: ['Each booking needs at least one adult (12 or older on the departure date)'] });
  }
  if (infants > adults) {
    errors.push({ field, messages: [`A booking cannot have more infants (${infants}) than adults (${adults})`] });
  }
  return errors.length > 0 ? { types: [], errors } : { types, errors };
}

function describe(type: PassengerType): string {
  if (type === PassengerType.Adult) return 'an adult (12+)';
  if (type === PassengerType.Child) return 'a child (2-11)';
  return 'an infant (under 2)';
}

function calendarDate(value: string): DateTime | null {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return null;
  const date = DateTime.fromISO(value, { zone: 'utc' });
  return date.isValid ? date : null;
}
