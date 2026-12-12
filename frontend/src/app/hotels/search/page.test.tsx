import { fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HotelSearchView } from '../../../features/hotels/hotel-search-view';
import { searchHotels } from '../../../lib/api/hotels';
import { emptyHotelSearch } from '../../../lib/hotels/search-query';
import HotelSearchPage from './page';

vi.mock('../../../lib/api/hotels', () => ({ searchHotels: vi.fn() }));
vi.mock('../../../lib/api/reference-data', () => ({ getReferenceCatalog: vi.fn().mockResolvedValue({ countries: [{ code: 'EG', name: 'Egypt', currency: 'EGP' }], cities: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }], attractions: [] }) }));
vi.mock('next/server', () => ({ connection: vi.fn(async () => undefined) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: { href: string; children: ReactNode; [key: string]: unknown }) => <a href={href} {...props}>{children}</a>,
}));

const search = vi.mocked(searchHotels);

describe('Hotel search page', () => {
  beforeEach(() => search.mockReset());

  it('shows the form and does not call the API before a search is submitted', async () => {
    render(await HotelSearchPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByRole('heading', { name: 'Search hotels' })).toBeInTheDocument();
    expect(search).not.toHaveBeenCalled();
  });

  it('shows field errors and does not call the API when the stay is invalid', async () => {
    render(await HotelSearchPage({
      searchParams: Promise.resolve({ cityId: 'cairo', checkIn: '2027-06-04', checkOut: '2027-06-01', guests: '2' }),
    }));
    expect(screen.getByText('checkOut must be after checkIn')).toBeInTheDocument();
    expect(search).not.toHaveBeenCalled();
  });

  it('lists hotels returned for the requested dates and distinguishes no results', async () => {
    search.mockResolvedValue({
      items: [{
        id: 'hotel-1',
        name: 'Nile View Hotel',
        address: '12 Corniche',
        city: { city_id: 'cairo', name: 'Cairo' },
        country: { code: 'EG', name: 'Egypt' },
        description: 'By the river',
        photos: [],
        starClassification: 4,
        amenities: [],
        availableRoomCount: 2,
      }],
      total: 1,
      page: 1,
      limit: 10,
      totalPages: 1,
      criteria: { checkIn: '2027-06-01', checkOut: '2027-06-04', guests: 2, rooms: 1 },
      filters: { minPrice: null, maxPrice: null, minRating: null, sort: null, order: null },
    });
    render(await HotelSearchPage({
      searchParams: Promise.resolve({ cityId: 'cairo', checkIn: '2027-06-01', checkOut: '2027-06-04', guests: '2' }),
    }));
    expect(search).toHaveBeenCalledWith({ cityId: 'cairo', checkIn: '2027-06-01', checkOut: '2027-06-04', guests: 2 });
    const hotelCard = screen.getByRole('link', { name: 'View details for Nile View Hotel' });
    expect(hotelCard).toHaveAttribute(
      'href',
      '/hotels/hotel-1?cityId=cairo&checkIn=2027-06-01&checkOut=2027-06-04&guests=2',
    );
    expect(hotelCard).toContainElement(screen.getByText('Nile View Hotel'));
    expect(hotelCard).toContainElement(screen.getByText('2 rooms free for these dates'));

    search.mockResolvedValue({
      items: [],
      total: 0,
      page: 1,
      limit: 10,
      totalPages: 0,
      criteria: { checkIn: '2027-06-01', checkOut: '2027-06-04', guests: 2, rooms: 1 },
      filters: { minPrice: null, maxPrice: null, minRating: null, sort: null, order: null },
    });
    render(await HotelSearchPage({
      searchParams: Promise.resolve({ countryCode: 'eg', checkIn: '2027-06-01', checkOut: '2027-06-04', guests: '2' }),
    }));
    expect(screen.getByRole('heading', { name: 'No hotels match this stay' })).toBeInTheDocument();
  });

  it('shows a search failure separately from an empty result', () => {
    render(<HotelSearchView values={emptyHotelSearch()} errors={{}} apiError="Hotel search is unavailable" />);
    expect(screen.getByRole('heading', { name: 'Search could not be completed' })).toBeInTheDocument();
    expect(screen.getByText('Hotel search is unavailable')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'No hotels match this stay' })).not.toBeInTheDocument();
  });

  it('associates destination validation with the city-or-country control group', async () => {
    render(<HotelSearchView values={emptyHotelSearch()} errors={{ destination: 'Choose a city or country.' }} />);

    await screen.findByRole('combobox', { name: 'Destination city' });
    const destination = screen.getByRole('group', { name: 'Destination' });
    expect(destination).toHaveAttribute('aria-describedby', 'hotel-destination-error');
    expect(within(destination).getByRole('alert')).toHaveTextContent('Choose a city or country.');
  });

  it('selecting a city also selects its canonical country for hotel search', async () => {
    render(<HotelSearchView values={emptyHotelSearch()} errors={{}} />);

    fireEvent.focus(await screen.findByRole('combobox', { name: 'Destination city' }));
    fireEvent.click(screen.getByRole('option', { name: 'Cairo, Egypt' }));

    expect(screen.getByRole('combobox', { name: 'Destination city' })).toHaveValue('Cairo, Egypt');
    expect(screen.getByRole('combobox', { name: 'Or search a country' })).toHaveValue('Egypt');
    const form = document.querySelector('form')!;
    const submitted = new FormData(form);
    expect(submitted.get('cityId')).toBe('cairo');
    expect(submitted.get('countryCode')).toBe('EG');
  });
});
