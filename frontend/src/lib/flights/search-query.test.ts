import { describe, expect, it } from 'vitest';
import {
  emptyFlightSearch,
  flightSearchHref,
  flightSearchPageHref,
  parseFlightSearch,
  refineFlightSearchHref,
  validateFlightSearch,
  type FlightSearchValues,
} from './search-query';

const oneWay = { departureAirport: 'cai', arrivalAirport: 'LHR', departureDate: '2027-12-05', passengers: '2' };
const values = (overrides: Partial<FlightSearchValues> = {}): FlightSearchValues => ({ ...emptyFlightSearch(), ...oneWay, departureAirport: 'CAI', ...overrides });

describe('flight search criteria in the address (FLT-11, GEN-14)', () => {
  it('shows only the form for a bare visit', () => {
    expect(parseFlightSearch({})).toMatchObject({ attempted: false, ready: false, errors: {} });
  });

  it('builds the exact backend query for a one-way search, upper-casing airport codes', () => {
    expect(parseFlightSearch(oneWay)).toMatchObject({
      ready: true,
      query: { tripType: 'one-way', departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', passengers: 2 },
    });
  });

  it('includes round-trip, refinement and page parameters only when set', () => {
    const parsed = parseFlightSearch({
      ...oneWay, tripType: 'round-trip', returnDate: '2027-12-09', cabinType: 'Business', minPrice: '1000', maxPrice: '90000',
      sort: 'departureTime', order: 'desc', page: '2', returnPage: '3',
    });
    expect(parsed.query).toEqual({
      tripType: 'round-trip', departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', returnDate: '2027-12-09',
      passengers: 2, cabinType: 'Business', minPrice: 1000, maxPrice: 90000, sort: 'departureTime', order: 'desc', page: 2, returnPage: 3,
    });
  });

  it('drops the return date and return page from a one-way query', () => {
    expect(parseFlightSearch({ ...oneWay, returnDate: '2027-12-09', returnPage: '2' }).query).not.toHaveProperty('returnDate');
  });

  it('does not call the API when the address is invalid', () => {
    expect(parseFlightSearch({ ...oneWay, arrivalAirport: 'CAI' })).toMatchObject({ attempted: true, ready: false });
  });
});

describe('client-side validation (GEN-16)', () => {
  it.each([
    [{ departureAirport: '' }, 'departureAirport', 'Choose a departure airport.'],
    [{ arrivalAirport: '' }, 'arrivalAirport', 'Choose an arrival airport.'],
    [{ arrivalAirport: 'CAI' }, 'arrivalAirport', 'The arrival airport must be different from the departure airport.'],
    [{ departureDate: '' }, 'departureDate', 'Choose a departure date.'],
    [{ departureDate: '2030-02-30' }, 'departureDate', 'Enter the departure date as YYYY-MM-DD.'],
    [{ departureDate: '2028-01-01' }, 'departureDate', 'Choose a date on or before 31 December 2027.'],
    [{ tripType: 'round-trip', returnDate: '2028-01-01' }, 'returnDate', 'Choose a date on or before 31 December 2027.'],
    [{ passengers: '' }, 'passengers', 'Enter the number of passengers.'],
    [{ passengers: '0' }, 'passengers', 'Passengers must be a whole number of at least 1.'],
    [{ passengers: '1.5' }, 'passengers', 'Passengers must be a whole number of at least 1.'],
    [{ tripType: 'round-trip' }, 'returnDate', 'Choose a return date for a round trip.'],
    [{ tripType: 'round-trip', returnDate: '2027-12-04' }, 'returnDate', 'The return date cannot be earlier than the departure date.'],
    [{ minPrice: '500', maxPrice: '100' }, 'maxPrice', 'The maximum price must not be lower than the minimum price.'],
    [{ minPrice: '-1' }, 'minPrice', 'Minimum price must be a valid platform-currency amount of 0 or more.'],
    [{ sort: 'rating' }, 'sort', 'Sort by price, duration or departure time.'],
    [{ order: 'desc' }, 'order', 'Choose what to sort by before choosing an order.'],
    [{ cabinType: 'Luxury' }, 'cabinType', 'Choose a cabin class from the list.'],
    [{ page: '0' }, 'page', 'Page must be a whole number of at least 1.'],
  ] as const)('%j -> %s error', (change, field, message) => {
    expect(validateFlightSearch(values(change as Partial<FlightSearchValues>))[field]).toBe(message);
  });

  it('accepts a same-day return and an equal minimum and maximum price (inclusive range)', () => {
    expect(validateFlightSearch(values({ tripType: 'round-trip', returnDate: '2027-12-05', minPrice: '100', maxPrice: '100' }))).toEqual({});
  });
});

describe('links that keep the search (FLT-15, GEN-05)', () => {
  const roundTrip = values({ tripType: 'round-trip', returnDate: '2027-12-09', sort: 'price', page: '2', returnPage: '3', outboundFlightId: 'f1', outboundCabinId: 'c1' });

  it('omits empty, default and one-way-only parameters', () => {
    expect(flightSearchHref(values({ page: '1', returnDate: '2027-12-09', outboundFlightId: 'f1' }))).toBe(
      '/flights/search?departureAirport=CAI&arrivalAirport=LHR&departureDate=2027-12-05&passengers=2',
    );
  });

  it('changing a refinement keeps the criteria and the outbound choice, and resets both pages', () => {
    const href = new URL(refineFlightSearchHref(roundTrip, { minPrice: '100', maxPrice: '900' }), 'http://x');
    expect(Object.fromEntries(href.searchParams)).toEqual({
      tripType: 'round-trip', departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', returnDate: '2027-12-09',
      passengers: '2', minPrice: '100', maxPrice: '900', sort: 'price', outboundFlightId: 'f1', outboundCabinId: 'c1',
    });
  });

  it('changing the cabin class drops the outbound choice, because that cabin may no longer be listed', () => {
    const href = new URL(refineFlightSearchHref(roundTrip, { cabinType: 'First' }), 'http://x');
    expect(href.searchParams.get('cabinType')).toBe('First');
    expect(href.searchParams.has('outboundFlightId')).toBe(false);
  });

  it('paging one leg keeps the other leg page and the outbound choice', () => {
    const href = new URL(flightSearchPageHref(roundTrip, 'return', 4), 'http://x');
    expect(href.searchParams.get('returnPage')).toBe('4');
    expect(href.searchParams.get('page')).toBe('2');
    expect(href.searchParams.get('outboundFlightId')).toBe('f1');
  });
});
