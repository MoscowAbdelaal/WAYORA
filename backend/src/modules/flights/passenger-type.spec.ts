import {
  INFANT_FARE_PERCENT,
  PassengerType,
  ageOn,
  classifyPassengers,
  occupiesSeat,
  passengerFare,
  passengerTypeForAge,
  seatsRequired,
} from './passenger-type';

describe('FLT-12(b) passenger types', () => {
  const DEPARTURE = '2030-12-05';
  const TODAY = '2030-11-20';

  describe('ageOn (completed years on the departure date)', () => {
    it.each([
      ['2018-12-05', 12, 'twelfth birthday on the departure date'],
      ['2018-12-06', 11, 'twelfth birthday the day after departure'],
      ['2028-12-05', 2, 'second birthday on the departure date'],
      ['2028-12-06', 1, 'second birthday the day after departure'],
      ['2030-12-05', 0, 'born on the departure date'],
      ['1960-01-01', 70, 'older adult'],
    ])('%s -> %i (%s)', (dateOfBirth, age) => {
      expect(ageOn(dateOfBirth, DEPARTURE)).toBe(age);
    });

    it('completes a 29 February birthday on 1 March in non-leap years', () => {
      expect(ageOn('2028-02-29', '2030-02-28')).toBe(1);
      expect(ageOn('2028-02-29', '2030-03-01')).toBe(2);
      expect(ageOn('2028-02-29', '2032-02-29')).toBe(4);
    });

    it.each(['2030-02-30', '2030-13-01', '05/12/2018', '2018-12-5', '', 'not a date'])(
      'returns null for an invalid date %j',
      (dateOfBirth) => expect(ageOn(dateOfBirth, DEPARTURE)).toBeNull(),
    );
  });

  describe('type, seat and fare rules', () => {
    it.each([
      [0, PassengerType.Infant],
      [1, PassengerType.Infant],
      [2, PassengerType.Child],
      [11, PassengerType.Child],
      [12, PassengerType.Adult],
      [40, PassengerType.Adult],
    ])('age %i is %s', (age, type) => expect(passengerTypeForAge(age)).toBe(type));

    it('gives adults and children a seat and infants none', () => {
      expect([PassengerType.Adult, PassengerType.Child, PassengerType.Infant].map(occupiesSeat)).toEqual([true, true, false]);
      expect(seatsRequired([PassengerType.Adult, PassengerType.Adult, PassengerType.Child, PassengerType.Infant, PassengerType.Infant])).toBe(3);
      expect(seatsRequired([])).toBe(0);
    });

    it('charges adults and children the cabin fare and infants 10% of it, rounded half up in minor units', () => {
      expect(INFANT_FARE_PERCENT).toBe(10);
      expect(passengerFare(PassengerType.Adult, 45050)).toBe(45050);
      expect(passengerFare(PassengerType.Child, 45050)).toBe(45050);
      expect(passengerFare(PassengerType.Infant, 45050)).toBe(4505);
      expect(passengerFare(PassengerType.Infant, 45055)).toBe(4506); // 4505.5 -> 4506
      expect(passengerFare(PassengerType.Infant, 45054)).toBe(4505); // 4505.4 -> 4505
      expect(passengerFare(PassengerType.Infant, 5)).toBe(1); // 0.5 -> 1
      expect(passengerFare(PassengerType.Infant, 4)).toBe(0);
    });

    it.each([-1, 10.5, Number.NaN, Number.MAX_SAFE_INTEGER + 2])('rejects an invalid cabin fare %p', (fare) => {
      expect(() => passengerFare(PassengerType.Infant, fare)).toThrow(RangeError);
    });
  });

  describe('classifyPassengers (one booking)', () => {
    const adult = { dateOfBirth: '1990-04-10' };
    const child = { dateOfBirth: '2022-06-01' };
    const infant = { dateOfBirth: '2030-01-15' };

    it('classifies every passenger by age on the outbound departure date', () => {
      expect(classifyPassengers([adult, child, infant], DEPARTURE, TODAY)).toEqual({
        types: [PassengerType.Adult, PassengerType.Child, PassengerType.Infant],
        errors: [],
      });
    });

    it('uses the departure date, not the booking date: a child who turns 12 before departure is an adult', () => {
      const turnsTwelveBeforeDeparture = { dateOfBirth: '2018-12-01' }; // 11 on TODAY, 12 on DEPARTURE
      expect(classifyPassengers([turnsTwelveBeforeDeparture], DEPARTURE, TODAY).types).toEqual([PassengerType.Adult]);
    });

    it('accepts a declared type that matches the date of birth and rejects one that does not', () => {
      expect(classifyPassengers([{ ...adult, type: PassengerType.Adult }, { ...infant, type: PassengerType.Infant }], DEPARTURE, TODAY))
        .toEqual({ types: [PassengerType.Adult, PassengerType.Infant], errors: [] });

      expect(classifyPassengers([adult, { ...child, type: PassengerType.Infant }], DEPARTURE, TODAY)).toEqual({
        types: [],
        errors: [{
          field: 'passengers.1.type',
          messages: ['type infant does not match the date of birth: the passenger is a child (2-11) on the departure date (2030-12-05)'],
        }],
      });
    });

    it('requires at least one adult', () => {
      expect(classifyPassengers([child, child], DEPARTURE, TODAY)).toEqual({
        types: [],
        errors: [{ field: 'passengers', messages: ['Each booking needs at least one adult (12 or older on the departure date)'] }],
      });
    });

    it('allows as many infants as adults but not more', () => {
      expect(classifyPassengers([adult, infant], DEPARTURE, TODAY).errors).toEqual([]);
      expect(classifyPassengers([adult, adult, infant, infant, child], DEPARTURE, TODAY).errors).toEqual([]);
      expect(classifyPassengers([adult, infant, infant], DEPARTURE, TODAY)).toEqual({
        types: [],
        errors: [{ field: 'passengers', messages: ['A booking cannot have more infants (2) than adults (1)'] }],
      });
    });

    it('reports both ratio errors for a booking of only infants', () => {
      expect(classifyPassengers([infant], DEPARTURE, TODAY).errors.map((error) => error.messages[0])).toEqual([
        'Each booking needs at least one adult (12 or older on the departure date)',
        'A booking cannot have more infants (1) than adults (0)',
      ]);
    });

    it('reports every invalid or future date of birth with its index, before the ratio rules', () => {
      expect(classifyPassengers([adult, { dateOfBirth: '2030-02-30' }, { dateOfBirth: '2030-11-21' }], DEPARTURE, TODAY)).toEqual({
        types: [],
        errors: [
          { field: 'passengers.1.dateOfBirth', messages: ['dateOfBirth must be a valid date in the format YYYY-MM-DD'] },
          { field: 'passengers.2.dateOfBirth', messages: ['dateOfBirth cannot be in the future'] },
        ],
      });
    });

    it('accepts a baby born today and uses a custom field prefix', () => {
      expect(classifyPassengers([adult, { dateOfBirth: TODAY }], DEPARTURE, TODAY, 'travellers'))
        .toEqual({ types: [PassengerType.Adult, PassengerType.Infant], errors: [] });
      expect(classifyPassengers([{ dateOfBirth: 'x' }], DEPARTURE, TODAY, 'travellers').errors[0].field).toBe('travellers.0.dateOfBirth');
    });

    it('rejects invalid reference dates as a programming error', () => {
      expect(() => classifyPassengers([adult], '05/12/2030', TODAY)).toThrow(RangeError);
      expect(() => classifyPassengers([adult], DEPARTURE, '2030-02-30')).toThrow(RangeError);
    });
  });
});
