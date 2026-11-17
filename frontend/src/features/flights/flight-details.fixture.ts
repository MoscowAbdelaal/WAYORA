import type { FlightDetails } from '../../types/flights';

/** A FLT-17 API response for tests, in the exact shape GET /api/flights/:id returns. */
export function flightDetailsFixture(overrides: Partial<FlightDetails> = {}): FlightDetails {
  return {
    flightId: '6712f8a64ed426807929a789',
    flightNumber: 'MS777',
    airline: { id: '6712f8a64ed426807929a456', name: 'EgyptAir', code: 'MS', logoUrl: 'https://cdn.example.com/ms.png' },
    departure: {
      airport: { iataCode: 'CAI', name: 'Cairo International Airport', city: { id: 'cairo', name: 'Cairo' }, country: { code: 'EG', name: 'Egypt' } },
      time: '2030-12-05T10:00:00.000Z',
      localTime: '2030-12-05T12:00',
      timeZone: 'Africa/Cairo',
      utcOffset: '+02:00',
    },
    arrival: {
      airport: { iataCode: 'LHR', name: 'Heathrow Airport', city: { id: 'london', name: 'London' }, country: { code: 'GB', name: 'United Kingdom' } },
      time: '2030-12-05T15:15:00.000Z',
      localTime: '2030-12-05T15:15',
      timeZone: 'Europe/London',
      utcOffset: '+00:00',
    },
    durationMinutes: 315,
    cabins: [
      { cabinId: 'c1', type: 'Economy', price: 45050, currency: 'EGP', availableSeats: 7, soldOut: false, freeBaggageAllowance: 1, maxBaggageWeightKg: 23 },
      { cabinId: 'c2', type: 'Business', price: 120000, currency: 'EGP', availableSeats: 0, soldOut: true, freeBaggageAllowance: 2, maxBaggageWeightKg: 32 },
    ],
    cancellationPolicy: {
      airlineId: '6712f8a64ed426807929a456',
      configured: true,
      version: 2,
      tiers: [{ daysBeforeDeparture: 7, refundPercentage: 50 }, { daysBeforeDeparture: 30, refundPercentage: 100 }],
      updatedAt: '2030-01-01T00:00:00.000Z',
    },
    ...overrides,
  };
}
