import type { ManagedFlight, ManagedFlightPage } from '../../../types/flights';

/** Shaped exactly like GET /api/flights/mine/:id. */
export function managedFlightFixture(overrides: Partial<ManagedFlight> = {}): ManagedFlight {
  return {
    id: 'f1',
    flightNumber: 'MS985',
    airlineId: 'a1',
    departureAirport: 'CAI',
    arrivalAirport: 'LHR',
    schedule: {
      departure: { utc: '2030-12-05T10:00:00Z', local: '2030-12-05T12:00:00+02:00', timeZone: 'Africa/Cairo' },
      arrival: { utc: '2030-12-05T15:00:00Z', local: '2030-12-05T15:00:00+00:00', timeZone: 'Europe/London' },
      durationMinutes: 300,
    },
    status: 'Scheduled',
    cancelledAt: null,
    cabins: [
      {
        id: 'c-eco', type: 'Economy', totalSeats: 10, bookedSeats: 4, heldSeats: 1, seatsRemaining: 5, price: 45050, currency: 'EGP',
        freeBaggageAllowance: 1, maxBaggageWeightKg: 23,
        extraBaggage: { source: 'airline', extraBagPrice: 25000, currency: 'EGP', maxExtraBagsPerPassenger: 2 },
      },
    ],
    ...overrides,
  };
}

export function managedPageFixture(overrides: Partial<ManagedFlightPage> = {}): ManagedFlightPage {
  return {
    items: [
      managedFlightFixture(),
      managedFlightFixture({ id: 'f2', flightNumber: 'MS986', status: 'Cancelled', cancelledAt: '2030-11-30T09:00:00.000Z', cabins: [] }),
    ],
    total: 12,
    page: 1,
    limit: 10,
    totalPages: 2,
    ...overrides,
  };
}
