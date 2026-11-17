import { BOOKING_REFERENCE_PATTERN, generateBookingReference } from './booking-reference';

describe('booking references (FLT-29)', () => {
  it('generates 8 upper-case characters without the look-alikes 0, O, 1 and I', () => {
    const references = Array.from({ length: 500 }, generateBookingReference);
    for (const reference of references) {
      expect(reference).toMatch(BOOKING_REFERENCE_PATTERN);
      expect(reference).not.toMatch(/[01OI]/);
    }
    expect(new Set(references).size).toBe(references.length);
  });
});
