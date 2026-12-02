/** Traveler search values as they appear in the address. The API receives the parsed query. */
export interface HotelSearchValues {
  cityId: string;
  countryCode: string;
  checkIn: string;
  checkOut: string;
  guests: string;
  rooms: string;
  minPrice: string;
  maxPrice: string;
  minRating: string;
  sort: string;
  order: string;
  page: string;
}

export interface HotelSearchQuery {
  cityId?: string;
  countryCode?: string;
  checkIn: string;
  checkOut: string;
  guests: number;
  rooms?: number;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  sort?: 'price' | 'rating';
  order?: 'asc' | 'desc';
  page?: number;
}

export interface ParsedHotelSearch {
  values: HotelSearchValues;
  errors: Record<string, string>;
  /** True once the traveler has sent any search field. A bare visit shows the form only. */
  attempted: boolean;
  ready: boolean;
  query?: HotelSearchQuery;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_HOTEL_SEARCH_DATE = '2027-12-31';

export function emptyHotelSearch(): HotelSearchValues {
  return {
    cityId: '',
    countryCode: '',
    checkIn: '',
    checkOut: '',
    guests: '',
    rooms: '',
    minPrice: '',
    maxPrice: '',
    minRating: '',
    sort: '',
    order: '',
    page: '',
  };
}

export function parseHotelSearch(raw: Record<string, string | undefined>): ParsedHotelSearch {
  const values: HotelSearchValues = { ...emptyHotelSearch() };
  (Object.keys(values) as Array<keyof HotelSearchValues>).forEach((key) => {
    values[key] = raw[key]?.trim() ?? '';
  });

  const attempted = (Object.keys(values) as Array<keyof HotelSearchValues>).some(
    (key) => key !== 'page' && values[key] !== '',
  );
  if (!attempted) return { values, errors: {}, attempted: false, ready: false };

  const errors: Record<string, string> = {};
  if (!values.cityId && !values.countryCode) {
    errors.destination = 'Enter a city id or a two-letter country code.';
  }
  if (values.countryCode && !/^[A-Za-z]{2}$/.test(values.countryCode)) {
    errors.countryCode = 'countryCode must be a two-letter seeded country code';
  }
  if (values.cityId.length > 80) errors.cityId = 'cityId is too long';

  if (!values.checkIn) errors.checkIn = 'checkIn is required';
  else if (!isCalendarDate(values.checkIn)) errors.checkIn = 'checkIn must be a calendar date (YYYY-MM-DD)';
  else if (values.checkIn > MAX_HOTEL_SEARCH_DATE) errors.checkIn = 'checkIn must be on or before 2027-12-31';
  else if (values.checkIn < todayUtc()) errors.checkIn = 'checkIn must not be before today (UTC)';

  if (!values.checkOut) errors.checkOut = 'checkOut is required';
  else if (!isCalendarDate(values.checkOut)) errors.checkOut = 'checkOut must be a calendar date (YYYY-MM-DD)';
  else if (values.checkOut > MAX_HOTEL_SEARCH_DATE) errors.checkOut = 'checkOut must be on or before 2027-12-31';
  else if (!errors.checkIn && values.checkOut <= values.checkIn) errors.checkOut = 'checkOut must be after checkIn';

  const guests = wholeNumber(values.guests);
  if (!values.guests) errors.guests = 'guests is required';
  else if (guests === null || guests < 1) errors.guests = 'guests must be a whole number of at least 1';

  let rooms: number | undefined;
  if (values.rooms) {
    const parsed = wholeNumber(values.rooms);
    if (parsed === null || parsed < 1) errors.rooms = 'rooms must be a whole number of at least 1';
    else rooms = parsed;
  }

  const minPrice = optionalMinor(values.minPrice, 'minPrice', errors);
  const maxPrice = optionalMinor(values.maxPrice, 'maxPrice', errors);
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    errors.maxPrice = 'maxPrice must not be lower than minPrice';
  }

  let minRating: number | undefined;
  if (values.minRating) {
    const parsed = wholeNumber(values.minRating);
    if (parsed === null || parsed < 1 || parsed > 5) errors.minRating = 'minRating must be a whole number from 1 to 5';
    else minRating = parsed;
  }

  let sort: HotelSearchQuery['sort'];
  if (values.sort) {
    if (values.sort !== 'price' && values.sort !== 'rating') errors.sort = 'sort must be price or rating';
    else sort = values.sort;
  }
  let order: HotelSearchQuery['order'];
  if (values.order) {
    if (!values.sort) errors.order = 'order requires sort';
    else if (values.order !== 'asc' && values.order !== 'desc') errors.order = 'order must be asc or desc';
    else order = values.order;
  }

  let page: number | undefined;
  if (values.page) {
    const parsed = wholeNumber(values.page);
    if (parsed === null || parsed < 1) errors.page = 'page must be a whole number of at least 1';
    else if (parsed > 1) page = parsed;
  }

  if (Object.keys(errors).length > 0) return { values, errors, attempted: true, ready: false };

  return {
    values,
    errors,
    attempted: true,
    ready: true,
    query: {
      ...(values.cityId ? { cityId: values.cityId } : {}),
      ...(values.countryCode ? { countryCode: values.countryCode.toUpperCase() } : {}),
      checkIn: values.checkIn,
      checkOut: values.checkOut,
      guests: guests as number,
      ...(rooms !== undefined ? { rooms } : {}),
      ...(minPrice !== undefined ? { minPrice } : {}),
      ...(maxPrice !== undefined ? { maxPrice } : {}),
      ...(minRating !== undefined ? { minRating } : {}),
      ...(sort ? { sort } : {}),
      ...(order ? { order } : {}),
      ...(page !== undefined ? { page } : {}),
    },
  };
}

export function hotelSearchHref(values: Partial<HotelSearchValues>, page?: number): string {
  const params = new URLSearchParams();
  const merged = { ...emptyHotelSearch(), ...values, ...(page !== undefined ? { page: page > 1 ? String(page) : '' } : {}) };
  (Object.keys(merged) as Array<keyof HotelSearchValues>).forEach((key) => {
    if (merged[key]) params.set(key, merged[key]);
  });
  const query = params.toString();
  return query ? `/hotels/search?${query}` : '/hotels/search';
}

export function hotelDetailsHref(hotelId: string, values: HotelSearchValues): string {
  const params = new URLSearchParams();
  (Object.keys(values) as Array<keyof HotelSearchValues>).forEach((key) => {
    if (key !== 'page' && values[key]) params.set(key, values[key]);
  });
  const query = params.toString();
  return query ? `/hotels/${encodeURIComponent(hotelId)}?${query}` : `/hotels/${encodeURIComponent(hotelId)}`;
}

/** Link only. Hotel reservation creation and payment belong to the reservation screen. */
export function hotelReservationHref(input: {
  hotelId: string;
  checkIn: string;
  checkOut: string;
  guests?: string;
  rooms?: string;
  roomId?: string;
}): string {
  const params = new URLSearchParams();
  params.set('hotelId', input.hotelId);
  params.set('checkIn', input.checkIn);
  params.set('checkOut', input.checkOut);
  if (input.guests) params.set('guests', input.guests);
  if (input.rooms) params.set('rooms', input.rooms);
  if (input.roomId) params.set('roomId', input.roomId);
  return `/hotel-bookings/new?${params.toString()}`;
}

function optionalMinor(value: string, field: string, errors: Record<string, string>): number | undefined {
  if (!value) return undefined;
  const parsed = wholeNumber(value);
  if (parsed === null) {
    errors[field] = `${field} must be a whole number of minor currency units`;
    return undefined;
  }
  return parsed;
}

function wholeNumber(value: string): number | null {
  if (!/^\d+$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

function isCalendarDate(value: string): boolean {
  if (!DATE.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
