import { CABIN_TYPES } from '../../types/flights';
import type { CabinType, FlightSearchQuery, FlightSortField, SortOrder, TripType } from '../../types/flights';

/**
 * Flight search criteria as they appear in the address (GEN-14: shareable, refreshable, Back-safe). Parameter names
 * are the backend's GET /api/flights/search names, plus the round-trip outbound selection (`outboundFlightId`,
 * `outboundCabinId`) that keeps a chosen pair intact through filters, sorting and pages.
 *
 * The checks below only prevent common input errors before calling the API (GEN-16). The backend stays
 * authoritative (GEN-13): a past date, for example, depends on the departure airport's time zone and is left to it.
 */
export interface FlightSearchValues {
  tripType: string;
  departureAirport: string;
  arrivalAirport: string;
  departureDate: string;
  returnDate: string;
  passengers: string;
  cabinType: string;
  minPrice: string;
  maxPrice: string;
  sort: string;
  order: string;
  page: string;
  returnPage: string;
  outboundFlightId: string;
  outboundCabinId: string;
}

export type FlightSearchField = keyof FlightSearchValues;

export interface ParsedFlightSearch {
  values: FlightSearchValues;
  errors: Partial<Record<FlightSearchField, string>>;
  /** True once any criterion was sent; a bare visit shows only the form. */
  attempted: boolean;
  ready: boolean;
  query?: FlightSearchQuery;
}

/** The criteria that define a search. Changing any of them starts a new search (pages and selection reset). */
export const CRITERIA_FIELDS = ['tripType', 'departureAirport', 'arrivalAirport', 'departureDate', 'returnDate', 'passengers'] as const;
/** Refinements (FLT-12(c), FLT-15). Changing them keeps the criteria and resets the pages. */
export const REFINEMENT_FIELDS = ['cabinType', 'minPrice', 'maxPrice', 'sort', 'order'] as const;

const FIELDS: FlightSearchField[] = [
  ...CRITERIA_FIELDS,
  ...REFINEMENT_FIELDS,
  'page',
  'returnPage',
  'outboundFlightId',
  'outboundCabinId',
];
const SORTS: FlightSortField[] = ['price', 'duration', 'departureTime'];
const ORDERS: SortOrder[] = ['asc', 'desc'];
const IATA = /^[A-Za-z]{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_SEARCH_DATE = '2027-12-31';
const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function emptyFlightSearch(): FlightSearchValues {
  return Object.fromEntries(FIELDS.map((field) => [field, ''])) as unknown as FlightSearchValues;
}

/** Reads raw query values (missing = ''), trims them and fills the defaults the form shows. */
export function readFlightSearchValues(raw: Partial<Record<string, string | undefined>>): FlightSearchValues {
  const values = emptyFlightSearch();
  FIELDS.forEach((field) => {
    values[field] = raw[field]?.trim() ?? '';
  });
  values.departureAirport = values.departureAirport.toUpperCase();
  values.arrivalAirport = values.arrivalAirport.toUpperCase();
  return values;
}

/** Client-side validation of the criteria and refinements (GEN-02/GEN-16). Returns errors keyed by field. */
export function validateFlightSearch(values: FlightSearchValues): Partial<Record<FlightSearchField, string>> {
  const errors: Partial<Record<FlightSearchField, string>> = {};
  const tripType = values.tripType || 'one-way';
  if (tripType !== 'one-way' && tripType !== 'round-trip') errors.tripType = 'Choose one-way or round trip.';

  if (!values.departureAirport) errors.departureAirport = 'Choose a departure airport.';
  else if (!IATA.test(values.departureAirport)) errors.departureAirport = 'Choose a departure airport from the list.';
  if (!values.arrivalAirport) errors.arrivalAirport = 'Choose an arrival airport.';
  else if (!IATA.test(values.arrivalAirport)) errors.arrivalAirport = 'Choose an arrival airport from the list.';
  else if (!errors.departureAirport && values.arrivalAirport === values.departureAirport) {
    errors.arrivalAirport = 'The arrival airport must be different from the departure airport.';
  }

  if (!values.departureDate) errors.departureDate = 'Choose a departure date.';
  else if (!isCalendarDate(values.departureDate)) errors.departureDate = 'Enter the departure date as YYYY-MM-DD.';
  else if (values.departureDate > MAX_SEARCH_DATE) errors.departureDate = 'Choose a date on or before 31 December 2027.';

  if (tripType === 'round-trip') {
    if (!values.returnDate) errors.returnDate = 'Choose a return date for a round trip.';
    else if (!isCalendarDate(values.returnDate)) errors.returnDate = 'Enter the return date as YYYY-MM-DD.';
    else if (values.returnDate > MAX_SEARCH_DATE) errors.returnDate = 'Choose a date on or before 31 December 2027.';
    else if (!errors.departureDate && values.returnDate < values.departureDate) {
      errors.returnDate = 'The return date cannot be earlier than the departure date.';
    }
  }

  const passengers = wholeNumber(values.passengers);
  if (!values.passengers) errors.passengers = 'Enter the number of passengers.';
  else if (passengers === null || passengers < 1) errors.passengers = 'Passengers must be a whole number of at least 1.';

  if (values.cabinType && !CABIN_TYPES.includes(values.cabinType as CabinType)) {
    errors.cabinType = 'Choose a cabin class from the list.';
  }
  const minPrice = values.minPrice ? wholeNumber(values.minPrice) : undefined;
  const maxPrice = values.maxPrice ? wholeNumber(values.maxPrice) : undefined;
  if (minPrice === null) errors.minPrice = 'Minimum price must be a valid platform-currency amount of 0 or more.';
  if (maxPrice === null) errors.maxPrice = 'Maximum price must be a valid platform-currency amount of 0 or more.';
  if (typeof minPrice === 'number' && typeof maxPrice === 'number' && minPrice > maxPrice) {
    errors.maxPrice = 'The maximum price must not be lower than the minimum price.';
  }
  if (values.sort && !SORTS.includes(values.sort as FlightSortField)) errors.sort = 'Sort by price, duration or departure time.';
  if (values.order) {
    if (!ORDERS.includes(values.order as SortOrder)) errors.order = 'Order must be ascending or descending.';
    else if (!values.sort) errors.order = 'Choose what to sort by before choosing an order.';
  }
  (['page', 'returnPage'] as const).forEach((field) => {
    if (values[field]) {
      const page = wholeNumber(values[field]);
      if (page === null || page < 1) errors[field] = 'Page must be a whole number of at least 1.';
    }
  });
  if (values.outboundFlightId && !ID.test(values.outboundFlightId)) errors.outboundFlightId = 'The selected outbound flight is not valid.';
  if (values.outboundCabinId && !ID.test(values.outboundCabinId)) errors.outboundCabinId = 'The selected outbound cabin is not valid.';
  return errors;
}

export function parseFlightSearch(raw: Partial<Record<string, string | undefined>>): ParsedFlightSearch {
  const values = readFlightSearchValues(raw);
  const attempted = CRITERIA_FIELDS.some((field) => field !== 'tripType' && values[field] !== '');
  if (!attempted) return { values, errors: {}, attempted: false, ready: false };

  const errors = validateFlightSearch(values);
  if (Object.keys(errors).length > 0) return { values, errors, attempted: true, ready: false };

  const tripType = (values.tripType || 'one-way') as TripType;
  const page = values.page ? Number(values.page) : 1;
  const returnPage = values.returnPage ? Number(values.returnPage) : 1;
  const query: FlightSearchQuery = {
    tripType,
    departureAirport: values.departureAirport,
    arrivalAirport: values.arrivalAirport,
    departureDate: values.departureDate,
    ...(tripType === 'round-trip' ? { returnDate: values.returnDate } : {}),
    passengers: Number(values.passengers),
    ...(values.cabinType ? { cabinType: values.cabinType as CabinType } : {}),
    ...(values.minPrice ? { minPrice: Number(values.minPrice) } : {}),
    ...(values.maxPrice ? { maxPrice: Number(values.maxPrice) } : {}),
    ...(values.sort ? { sort: values.sort as FlightSortField } : {}),
    ...(values.order ? { order: values.order as SortOrder } : {}),
    ...(page > 1 ? { page } : {}),
    ...(tripType === 'round-trip' && returnPage > 1 ? { returnPage } : {}),
  };
  return { values, errors, attempted: true, ready: true, query };
}

/** Query string of the given values, without empty fields or one-way-only noise. */
export function flightSearchParams(values: Partial<FlightSearchValues>): URLSearchParams {
  const merged = { ...emptyFlightSearch(), ...values };
  const roundTrip = merged.tripType === 'round-trip';
  const params = new URLSearchParams();
  FIELDS.forEach((field) => {
    const value = merged[field];
    if (!value) return;
    if (!roundTrip && (field === 'returnDate' || field === 'returnPage' || field === 'outboundFlightId' || field === 'outboundCabinId')) return;
    if (field === 'tripType' && value === 'one-way') return;
    if ((field === 'page' || field === 'returnPage') && value === '1') return;
    params.set(field, value);
  });
  return params;
}

export function flightSearchHref(values: Partial<FlightSearchValues>): string {
  const query = flightSearchParams(values).toString();
  return query ? `/flights/search?${query}` : '/flights/search';
}

/** Same criteria, with refinements changed: pages go back to 1; a cabin-class change also drops the outbound choice. */
export function refineFlightSearchHref(values: FlightSearchValues, changes: Partial<Pick<FlightSearchValues, (typeof REFINEMENT_FIELDS)[number]>>): string {
  const next: FlightSearchValues = { ...values, ...changes, page: '', returnPage: '' };
  if (changes.cabinType !== undefined && changes.cabinType !== values.cabinType) {
    next.outboundFlightId = '';
    next.outboundCabinId = '';
  }
  return flightSearchHref(next);
}

/** Same search on another page of one leg; the other leg's page and the outbound choice are kept. */
export function flightSearchPageHref(values: FlightSearchValues, leg: 'outbound' | 'return', page: number): string {
  return flightSearchHref({ ...values, [leg === 'outbound' ? 'page' : 'returnPage']: String(page) });
}

/** The whole search state carried to details pages, so "Back to results" restores the exact page and selection. */
export function searchContextParams(values: FlightSearchValues): URLSearchParams {
  return flightSearchParams(values);
}

export function isCalendarDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function wholeNumber(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}
