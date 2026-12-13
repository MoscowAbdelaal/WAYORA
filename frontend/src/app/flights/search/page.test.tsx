import { render, screen, within } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flightDetailsFixture } from '../../../features/flights/flight-details.fixture';
import {
  airportsFixture,
  oneWayResponseFixture,
  roundTripResponseFixture,
  searchResultFixture,
} from '../../../features/flights/flight-search.fixture';
import { getFlightDetails, listAirports, searchFlights } from '../../../lib/api/flights';
import FlightSearchPage from './page';

vi.mock('../../../lib/api/flights', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/api/flights')>()),
  listAirports: vi.fn(),
  searchFlights: vi.fn(),
  getFlightDetails: vi.fn(),
}));
vi.mock('next/link', async () => {
  const { createElement } = await import('react');
  return {
    default: (props: AnchorHTMLAttributes<HTMLAnchorElement> & { scroll?: boolean }) => {
      const { href, scroll, children, ...rest } = props;
      return createElement('a', {
        ...rest,
        href,
        'data-next-scroll': scroll === false ? 'preserve' : undefined,
      }, children);
    },
  };
});
vi.mock('next/server', () => ({ connection: vi.fn(async () => undefined) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('../../../components/auth/auth-provider', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'Registered User' }, loading: false }) }));

const search = vi.mocked(searchFlights);
const details = vi.mocked(getFlightDetails);
const oneWay = { departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', passengers: '2' };
const roundTrip = { ...oneWay, tripType: 'round-trip', returnDate: '2027-12-05' };
const renderPage = async (params: Record<string, string> = {}) =>
  render(await FlightSearchPage({ searchParams: Promise.resolve(params) }));
const query = (href: string | null) => Object.fromEntries(new URL(href ?? '', 'http://x').searchParams);

describe('flight search page (FLT-11, FLT-12, FLT-15, GEN-04/05/06)', () => {
  beforeEach(() => {
    vi.mocked(listAirports).mockResolvedValue(airportsFixture);
    search.mockReset();
    details.mockReset();
  });

  it('shows only the form on a bare visit and does not search', async () => {
    await renderPage();
    expect(screen.getByRole('heading', { level: 1, name: 'Search flights' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Flight search' })).toBeInTheDocument();
    expect(search).not.toHaveBeenCalled();
  });

  it('does not call the backend for invalid criteria in the address and shows the field errors', async () => {
    await renderPage({ ...oneWay, arrivalAirport: 'CAI' });
    expect(search).not.toHaveBeenCalled();
    expect(screen.getByText('The arrival airport must be different from the departure airport.')).toBeInTheDocument();
  });

  it('searches with the exact backend parameters', async () => {
    search.mockResolvedValue(oneWayResponseFixture());
    await renderPage({ ...oneWay, sort: 'price', order: 'desc', page: '2' });
    expect(search).toHaveBeenCalledWith({ tripType: 'one-way', departureAirport: 'CAI', arrivalAirport: 'LHR', departureDate: '2027-12-05', passengers: 2, sort: 'price', order: 'desc', page: 2 });
  });

  describe('one-way results', () => {
    beforeEach(() => search.mockResolvedValue(oneWayResponseFixture()));

    it('loads price refinements from cabin currency when the response has no top-level currency', async () => {
      search.mockResolvedValue(oneWayResponseFixture({ currency: undefined }));
      await renderPage(oneWay);

      expect(screen.getByLabelText('Minimum price (EGP)')).toBeEnabled();
      expect(screen.getByLabelText('Maximum price (EGP)')).toBeEnabled();
      expect(screen.queryByText('Search flights first to load the platform currency.')).not.toBeInTheDocument();
    });

    it('shows airline, flight number, route with cities, local times with zones, duration, fares, seats and baggage', async () => {
      await renderPage(oneWay);
      const card = screen.getByRole('article', { name: 'EgyptAir flight MS777, CAI to LHR' });
      expect(within(card).getByRole('img', { name: 'EgyptAir logo' })).toBeInTheDocument();
      expect(within(card).getByText('CAI · Cairo')).toBeInTheDocument();
      expect(within(card).getByText('LHR · London')).toBeInTheDocument();
      expect(within(card).getByText('12:00')).toHaveAttribute('dateTime', '2030-12-05T10:00:00.000Z');
      expect(within(card).getByText('Local time at CAI (Africa/Cairo, UTC+02:00)')).toBeInTheDocument();
      expect(within(card).getByText('Local time at LHR (Europe/London, UTC+00:00)')).toBeInTheDocument();
      expect(within(card).getByText('5h 15m')).toBeInTheDocument();
      expect(within(card).getByText('EGP 450.50')).toBeInTheDocument();
      expect(within(card).getByText(/1 free bag, up to 23 kg each · 7 seats left/)).toBeInTheDocument();
      expect(within(card).getByText(/2 free bags, up to 32 kg each · 1 seat left/)).toBeInTheDocument();
    });

    it('marks an arrival on the next local day', async () => {
      await renderPage(oneWay);
      const overnight = screen.getByRole('article', { name: 'EgyptAir flight MS985, CAI to LHR' });
      expect(within(overnight).getByText('01:45')).toBeInTheDocument();
      expect(within(overnight).getByText('+1 day')).toBeInTheDocument();
      expect(within(screen.getByRole('article', { name: /MS777/ })).queryByText('+1 day')).not.toBeInTheDocument();
    });

    it('hands the chosen flight, cabin and search context to the booking flow', async () => {
      await renderPage(oneWay);
      expect(screen.getByRole('button', { name: 'Select: Business on MS777' })).toBeInTheDocument();
    });

    it('links each result to its details page, carrying the search for "Back to results"', async () => {
      await renderPage({ ...oneWay, sort: 'price' });
      const link = screen.getByRole('link', { name: 'Flight details for MS777' });
      expect(link.getAttribute('href')).toMatch(/^\/flights\/f-out-1\?/);
      expect(query(link.getAttribute('href'))).toMatchObject({ departureAirport: 'CAI', sort: 'price', passengers: '2' });
    });

    it('paginates by the backend page count and keeps the criteria in the page links (GEN-05)', async () => {
      await renderPage({ ...oneWay, minPrice: '100' });
      const pager = screen.getByRole('navigation', { name: 'Flight result pages' });
      expect(within(pager).getByText(/\(12 flights\)/)).toBeInTheDocument();
      expect(query(within(pager).getByRole('link', { name: 'Next page' }).getAttribute('href'))).toEqual({ ...oneWay, minPrice: '100', page: '2' });
    });

    it('offers a refresh because seats change after loading (stale data)', async () => {
      await renderPage(oneWay);
      expect(screen.getByRole('button', { name: 'Refresh results' })).toBeInTheDocument();
    });
  });

  it('shows the friendly "no flights found" state with a way to change the search (FLT-11, GEN-04)', async () => {
    search.mockResolvedValue(oneWayResponseFixture({ items: [], total: 0, totalPages: 0 }));
    await renderPage({ ...oneWay, maxPrice: '10' });
    expect(screen.getByRole('heading', { name: 'No flights found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change your search' })).toHaveAttribute('href', '#flight-search');
    expect(query(screen.getByRole('link', { name: 'Clear filters' }).getAttribute('href'))).toEqual(oneWay);
  });

  it('offers nearby dates only when a live search confirms availability', async () => {
    search.mockResolvedValueOnce(oneWayResponseFixture({ items: [], total: 0, totalPages: 0 }));
    search.mockResolvedValue(oneWayResponseFixture());
    await renderPage(oneWay);
    const section = screen.getByRole('region', { name: 'Nearby dates with flights' });
    expect(within(section).getAllByRole('link')).toHaveLength(3);
    expect(within(section).getByRole('link', { name: 'Dec 4' })).toHaveAttribute('href', expect.stringContaining('departureDate=2027-12-04'));
    expect(search).toHaveBeenCalledTimes(5);
  });

  it('maps backend field errors onto the form fields (GEN-02)', async () => {
    search.mockRejectedValue({ statusCode: 400, message: ['departureDate cannot be in the past'], errors: [{ field: 'departureDate', messages: ['departureDate cannot be in the past'] }] });
    await renderPage(oneWay);
    expect(screen.getByLabelText('Departure date')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('departureDate cannot be in the past')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Search could not be completed' })).not.toBeInTheDocument();
  });

  it('explains service failures with a recovery hint', async () => {
    search.mockRejectedValue({ statusCode: 503, message: 'The platform currency is not configured' });
    await renderPage(oneWay);
    expect(screen.getByRole('heading', { name: 'Search could not be completed' })).toBeInTheDocument();
    expect(screen.getByText('The platform currency is not configured')).toBeInTheDocument();
  });

  it('shows an error state when the airport list is unavailable', async () => {
    vi.mocked(listAirports).mockRejectedValue({ statusCode: 503, message: 'Airport reference data has not been seeded' });
    await renderPage();
    expect(screen.getByRole('heading', { name: 'Flight search is unavailable' })).toBeInTheDocument();
  });

  describe('round trip pairing (FLT-12(a))', () => {
    beforeEach(() => search.mockResolvedValue(roundTripResponseFixture()));

    it('asks for the outbound first; return options cannot be chosen yet', async () => {
      await renderPage(roundTrip);
      expect(screen.getByText('1. Choose your outbound flight')).toHaveAttribute('aria-current', 'step');
      const returns = screen.getByRole('region', { name: 'Return flights' });
      expect(within(returns).getAllByText('Choose an outbound flight first')).toHaveLength(2);
      expect(within(returns).queryByRole('button')).not.toBeInTheDocument();
      const choose = screen.getByRole('link', { name: 'Choose outbound Economy on MS777' });
      expect(query(choose.getAttribute('href'))).toEqual({ ...roundTrip, outboundFlightId: 'f-out-1', outboundCabinId: 'c-eco' });
      expect(choose).toHaveAttribute('data-next-scroll', 'preserve');
    });

    it('after choosing, only returns departing after the outbound lands can be selected, as one round trip', async () => {
      details.mockResolvedValue({ status: 'found', flight: { ...flightDetailsFixture(), flightId: 'f-out-1', cabins: [{ ...flightDetailsFixture().cabins[0], cabinId: 'c-eco', availableSeats: 5 }] } });
      await renderPage({ ...roundTrip, outboundFlightId: 'f-out-1', outboundCabinId: 'c-eco' });
      expect(details).toHaveBeenCalledWith('f-out-1');
      expect(screen.getByRole('region', { name: 'Selected outbound flight' })).toHaveTextContent('Outbound: EgyptAir MS777 · Economy');

      const early = screen.getByRole('article', { name: /MS778/ });
      expect(within(early).getByText('Departs before your outbound flight lands, so it cannot be combined with it.')).toBeInTheDocument();
      expect(within(early).getByText('Not combinable')).toBeInTheDocument();
      const late = screen.getByRole('article', { name: /MS780/ });
      expect(within(late).getByRole('button', { name: /^Select round trip: MS777 Economy out, MS780 Economy back$/ })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'View both flights with return MS780' }).getAttribute('href')).toMatch(/^\/flights\/trip\?.*returnFlightId=f-ret-late/);
    });

    it('keeps the outbound choice and the other leg page through pagination, filters and sorting', async () => {
      details.mockResolvedValue({ status: 'found', flight: { ...flightDetailsFixture(), flightId: 'f-out-1', cabins: [{ ...flightDetailsFixture().cabins[0], cabinId: 'c-eco', availableSeats: 5 }] } });
      await renderPage({ ...roundTrip, outboundFlightId: 'f-out-1', outboundCabinId: 'c-eco', sort: 'price', returnPage: '1' });
      const next = within(screen.getByRole('navigation', { name: 'Outbound result pages' })).getByRole('link', { name: 'Next page' });
      expect(query(next.getAttribute('href'))).toEqual({ ...roundTrip, sort: 'price', page: '2', outboundFlightId: 'f-out-1', outboundCabinId: 'c-eco' });
      expect(search).toHaveBeenCalledWith(expect.objectContaining({ tripType: 'round-trip', returnDate: '2027-12-05', sort: 'price' }));
    });

    it('explains a stale outbound choice and offers to choose again', async () => {
      details.mockResolvedValue({ status: 'not-found' });
      await renderPage({ ...roundTrip, outboundFlightId: 'gone', outboundCabinId: 'c-eco' });
      expect(screen.getByRole('heading', { name: 'Your outbound choice is no longer available' })).toBeInTheDocument();
      expect(query(screen.getByRole('link', { name: 'Choose another outbound flight' }).getAttribute('href'))).toEqual(roundTrip);
    });

    it('reports too few seats left in the chosen outbound cabin', async () => {
      details.mockResolvedValue({ status: 'found', flight: { ...flightDetailsFixture(), cabins: [{ ...flightDetailsFixture().cabins[0], cabinId: 'c-eco', availableSeats: 1 }] } });
      await renderPage({ ...roundTrip, outboundFlightId: 'f-out-1', outboundCabinId: 'c-eco' });
      expect(screen.getByText(/Only 1 seat is left in Economy/)).toBeInTheDocument();
    });

    it('shows "no flights found" when either leg has no combinable option', async () => {
      search.mockResolvedValue(roundTripResponseFixture({ outbound: { items: [], currency: 'EGP', total: 0, page: 1, limit: 10, totalPages: 0 }, return: { items: [], currency: 'EGP', total: 0, page: 1, limit: 10, totalPages: 0 } }));
      await renderPage(roundTrip);
      expect(screen.getByRole('heading', { name: 'No flights found' })).toBeInTheDocument();
    });

    it('lays out the two legs side by side on wide screens and stacked on mobile', async () => {
      search.mockResolvedValue(roundTripResponseFixture({ outbound: { items: [searchResultFixture()], currency: 'EGP', total: 1, page: 1, limit: 10, totalPages: 1 } }));
      await renderPage(roundTrip);
      const outbound = screen.getByRole('region', { name: 'Outbound flights' });
      expect(outbound.parentElement).toHaveClass('grid', 'xl:grid-cols-2');
      expect(outbound.parentElement?.className).not.toMatch(/(^|\s)grid-cols-2/);
    });
  });
});
