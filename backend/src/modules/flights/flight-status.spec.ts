import { ConflictException } from '@nestjs/common';
import {
  FlightAction,
  FlightStatus,
  assertFlightAllows,
  bookableFlightFilter,
  canFlightTransition,
  effectiveFlightStatus,
  flightStatusesThatCanBecome,
  isFlightActionAllowed,
} from './flight-status';

const DEPARTURE = new Date('2030-12-05T10:00:00.000Z');
const before = new Date(DEPARTURE.getTime() - 1);
const after = new Date(DEPARTURE.getTime() + 1);
const flight = (status: FlightStatus) => ({ status, departureTime: DEPARTURE });

describe('flight status rules (FLT-30)', () => {
  it('defines exactly the three statuses', () => {
    expect(Object.values(FlightStatus).sort()).toEqual(['Cancelled', 'Departed', 'Scheduled']);
  });

  describe('effectiveFlightStatus', () => {
    it('is Scheduled one moment before departure and Departed from the departure instant on', () => {
      expect(effectiveFlightStatus(flight(FlightStatus.Scheduled), before)).toBe(FlightStatus.Scheduled);
      expect(effectiveFlightStatus(flight(FlightStatus.Scheduled), DEPARTURE)).toBe(FlightStatus.Departed);
      expect(effectiveFlightStatus(flight(FlightStatus.Scheduled), after)).toBe(FlightStatus.Departed);
    });

    it('keeps the final statuses regardless of time', () => {
      expect(effectiveFlightStatus(flight(FlightStatus.Cancelled), before)).toBe(FlightStatus.Cancelled);
      expect(effectiveFlightStatus(flight(FlightStatus.Cancelled), after)).toBe(FlightStatus.Cancelled);
      expect(effectiveFlightStatus(flight(FlightStatus.Departed), before)).toBe(FlightStatus.Departed);
    });

    it('compares UTC instants, so the same instant written with an offset is the same moment', () => {
      expect(effectiveFlightStatus(flight(FlightStatus.Scheduled), new Date('2030-12-05T12:00:00+02:00'))).toBe(FlightStatus.Departed);
      expect(effectiveFlightStatus(flight(FlightStatus.Scheduled), new Date('2030-12-05T11:59:59+02:00'))).toBe(FlightStatus.Scheduled);
    });
  });

  describe('transitions', () => {
    it('allows only Scheduled -> Cancelled and Scheduled -> Departed', () => {
      const allowed = Object.values(FlightStatus).flatMap((from) =>
        Object.values(FlightStatus).filter((to) => canFlightTransition(from, to)).map((to) => `${from}->${to}`));
      expect(allowed.sort()).toEqual(['Scheduled->Cancelled', 'Scheduled->Departed']);
    });

    it.each([
      [FlightStatus.Cancelled, FlightStatus.Scheduled],
      [FlightStatus.Cancelled, FlightStatus.Departed],
      [FlightStatus.Departed, FlightStatus.Scheduled],
      [FlightStatus.Departed, FlightStatus.Cancelled],
    ])('rejects leaving the final status %s (to %s)', (from, to) => {
      expect(canFlightTransition(from, to)).toBe(false);
    });

    it('only Scheduled flights can become Departed or Cancelled', () => {
      expect(flightStatusesThatCanBecome(FlightStatus.Departed)).toEqual([FlightStatus.Scheduled]);
      expect(flightStatusesThatCanBecome(FlightStatus.Cancelled)).toEqual([FlightStatus.Scheduled]);
      expect(flightStatusesThatCanBecome(FlightStatus.Scheduled)).toEqual([]);
    });
  });

  describe('allowed actions', () => {
    const actions: FlightAction[] = ['edit', 'configure cabins', 'cancel', 'book'];

    it.each(actions)('allows %s only for an effectively Scheduled flight', (action) => {
      expect(isFlightActionAllowed(flight(FlightStatus.Scheduled), action, before)).toBe(true);
      expect(isFlightActionAllowed(flight(FlightStatus.Scheduled), action, DEPARTURE)).toBe(false);
      expect(isFlightActionAllowed(flight(FlightStatus.Cancelled), action, before)).toBe(false);
      expect(isFlightActionAllowed(flight(FlightStatus.Departed), action, before)).toBe(false);
    });

    it.each([
      ['edit', 'Only Scheduled flights can be edited; this flight is Departed'],
      ['configure cabins', 'Cabins can only be configured for Scheduled flights; this flight is Departed'],
      ['cancel', 'Only Scheduled flights can be cancelled; this flight is Departed'],
      ['book', 'This flight is Departed and cannot be booked'],
    ] as [FlightAction, string][])('rejects %s on an overdue Scheduled flight with a 409 naming Departed', (action, message) => {
      const attempt = () => assertFlightAllows(flight(FlightStatus.Scheduled), action, after);
      expect(attempt).toThrow(ConflictException);
      expect(attempt).toThrow(message);
    });

    it('names the stored final status for Cancelled flights', () => {
      expect(() => assertFlightAllows(flight(FlightStatus.Cancelled), 'book', before)).toThrow('This flight is Cancelled and cannot be booked');
    });
  });

  it('builds the bookable filter from the current time', () => {
    expect(bookableFlightFilter(DEPARTURE)).toEqual({ status: FlightStatus.Scheduled, departureTime: { $gt: DEPARTURE } });
  });
});
