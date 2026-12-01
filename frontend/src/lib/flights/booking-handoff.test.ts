import { describe, expect, it } from 'vitest';
import { FLIGHT_BOOKING_START_PATH, flightBookingHref, loginRedirectHref } from './booking-handoff';

describe('hand-off to the booking flow (#238)', () => {
  it('passes the one-way flight, cabin and search context', () => {
    const href = new URL(flightBookingHref({
      tripType: 'one-way', flightId: 'f1', cabinId: 'c1', passengers: 2, departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05',
      returnFlightId: 'ignored', returnDate: '2030-12-09',
    }), 'http://x');
    expect(href.pathname).toBe(FLIGHT_BOOKING_START_PATH);
    expect(Object.fromEntries(href.searchParams)).toEqual({
      tripType: 'one-way', flightId: 'f1', cabinId: 'c1', passengers: '2', departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05',
    });
  });

  it('passes both segments of a round trip as one selection', () => {
    const href = new URL(flightBookingHref({
      tripType: 'round-trip', flightId: 'f1', cabinId: 'c1', returnFlightId: 'f2', returnCabinId: 'c2', passengers: 1,
      departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2030-12-05', returnDate: '2030-12-09',
    }), 'http://x');
    expect(Object.fromEntries(href.searchParams)).toMatchObject({ tripType: 'round-trip', flightId: 'f1', cabinId: 'c1', returnFlightId: 'f2', returnCabinId: 'c2', returnDate: '2030-12-09' });
  });

  it('sends guests to login with the selection as the return address (ACC-10)', () => {
    expect(loginRedirectHref('/flight-bookings/new?flightId=f1&cabinId=c1')).toBe('/login?returnTo=%2Fflight-bookings%2Fnew%3FflightId%3Df1%26cabinId%3Dc1');
  });
});
