import { CabinType } from './cabin-type';
import { SEAT_ID_PATTERN, cabinSeatLayout, isSeatInLayout, seatOrdinal, seatsRemovedByResize } from './seat-layout';

describe('seat layouts (FLT-28)', () => {
  it('fills rows from 1 with the cabin category letters, leaving the last row partial', () => {
    expect(cabinSeatLayout(CabinType.Economy, 8).map((seat) => seat.seatId)).toEqual(['1A', '1B', '1C', '1D', '1E', '1F', '2A', '2B']);
    expect(cabinSeatLayout(CabinType.Business, 6).map((seat) => seat.seatId)).toEqual(['1A', '1C', '1D', '1F', '2A', '2C']);
    expect(cabinSeatLayout(CabinType.First, 4).at(-1)).toEqual({ seatId: '1F', row: 1, letter: 'F' });
    expect(cabinSeatLayout(CabinType.PremiumEconomy, 0)).toEqual([]);
  });

  it('produces exactly totalSeats unique seat IDs', () => {
    const seats = cabinSeatLayout(CabinType.Economy, 187).map((seat) => seat.seatId);
    expect(seats).toHaveLength(187);
    expect(new Set(seats).size).toBe(187);
    expect(seats.every((seatId) => SEAT_ID_PATTERN.test(seatId))).toBe(true);
    expect(seats.at(-1)).toBe('32A');
  });

  it.each([
    [CabinType.Economy, 8, '2B', true],
    [CabinType.Economy, 8, '2C', false], // beyond the seat count
    [CabinType.Business, 8, '1B', false], // B is not a Business letter
    [CabinType.Economy, 8, '0A', false],
    [CabinType.Economy, 8, '01A', false],
    [CabinType.Economy, 8, '1a', false],
    [CabinType.Economy, 8, 'A1', false],
    [CabinType.Economy, 8, '', false],
  ])('%s cabin with %i seats: %s in layout = %s', (type, total, seatId, expected) => {
    expect(isSeatInLayout(type, total, seatId as string)).toBe(expected);
  });

  it('gives each seat its zero-based layout position, and null for IDs the category cannot have', () => {
    expect(seatOrdinal(CabinType.Economy, '1A')).toBe(0);
    expect(seatOrdinal(CabinType.Economy, '2B')).toBe(7);
    expect(seatOrdinal(CabinType.Business, '3F')).toBe(11);
    expect(seatOrdinal(CabinType.Business, '1B')).toBeNull();
    expect(seatOrdinal(CabinType.Economy, '01A')).toBeNull();
    cabinSeatLayout(CabinType.PremiumEconomy, 20).forEach((seat, index) => expect(seatOrdinal(CabinType.PremiumEconomy, seat.seatId)).toBe(index));
  });

  it('lists the seats a lower seat count removes, and none when it does not decrease', () => {
    expect(seatsRemovedByResize(CabinType.Economy, 8, 6)).toEqual(['2A', '2B']);
    expect(seatsRemovedByResize(CabinType.Economy, 8, 8)).toEqual([]);
    expect(seatsRemovedByResize(CabinType.Economy, 8, 20)).toEqual([]);
  });
});
