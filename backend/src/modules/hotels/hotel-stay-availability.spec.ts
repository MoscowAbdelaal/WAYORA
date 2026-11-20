import { selectRoomsForRequest, stayCoveredByPeriods, utcCalendarDate } from './hotel-stay-availability';

describe('hotel stay availability (HTL-11)', () => {
  it('requires every night of the stay, including nights joined by adjacent periods', () => {
    expect(stayCoveredByPeriods([{ startDate: '2026-12-01', endDate: '2026-12-04' }], '2026-12-01', '2026-12-04')).toBe(true);
    expect(stayCoveredByPeriods(
      [{ startDate: '2026-12-01', endDate: '2026-12-03' }, { startDate: '2026-12-03', endDate: '2026-12-05' }],
      '2026-12-01',
      '2026-12-05',
    )).toBe(true);
    expect(stayCoveredByPeriods([{ startDate: '2026-12-01', endDate: '2026-12-02' }], '2026-12-01', '2026-12-04')).toBe(false);
    expect(stayCoveredByPeriods(
      [{ startDate: '2026-12-01', endDate: '2026-12-02' }, { startDate: '2026-12-03', endDate: '2026-12-05' }],
      '2026-12-01',
      '2026-12-04',
    )).toBe(false);
    expect(stayCoveredByPeriods([{ startDate: '2026-12-02', endDate: '2026-12-06' }], '2026-12-01', '2026-12-04')).toBe(false);
  });

  it('keeps the requested number of highest-occupancy rooms only when they can hold the guests', () => {
    const rooms = [
      { id: 'small', maxOccupancy: 2 },
      { id: 'large', maxOccupancy: 3 },
      { id: 'spare', maxOccupancy: 2 },
    ];
    expect(selectRoomsForRequest(rooms, 2, 5)?.map((room) => room.id)).toEqual(['large', 'small']);
    expect(selectRoomsForRequest(rooms, 2, 6)).toBeNull();
    expect(selectRoomsForRequest(rooms, 1, 3)?.map((room) => room.id)).toEqual(['large']);
    expect(selectRoomsForRequest(rooms, 1, 4)).toBeNull();
    expect(selectRoomsForRequest(rooms, 3, 2)?.map((room) => room.id)).toEqual(['large', 'small', 'spare']);
    expect(selectRoomsForRequest(rooms, 4, 2)).toBeNull();
    expect(rooms.map((room) => room.id)).toEqual(['small', 'large', 'spare']);
  });

  it('reads today from the UTC calendar date', () => {
    expect(utcCalendarDate(new Date('2026-11-20T23:30:00.000Z'))).toBe('2026-11-20');
    expect(utcCalendarDate(new Date('2026-11-21T00:30:00.000Z'))).toBe('2026-11-21');
  });
});
