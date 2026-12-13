import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hotelDetailsFixture } from '../hotels/hotel-details.fixture';
import { HomeRecommendations } from './home-recommendations';
import { getReferenceCatalog } from '../../lib/api/reference-data';
import { listItineraries, searchPublicItineraries } from '../../lib/api/itineraries';
import { getHotelDetails, searchHotels } from '../../lib/api/hotels';
import { useAuth } from '../../components/auth/auth-provider';
import { listHotelReservations } from '../../lib/api/hotel-reservations';

vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../components/auth/auth-provider', () => ({ useAuth: vi.fn() }));
vi.mock('../../lib/api/reference-data', () => ({ getReferenceCatalog: vi.fn() }));
vi.mock('../../lib/api/itineraries', () => ({ searchPublicItineraries: vi.fn(), listItineraries: vi.fn() }));
vi.mock('../../lib/api/hotels', () => ({ getHotelDetails: vi.fn(), searchHotels: vi.fn() }));
vi.mock('../../lib/api/hotel-reservations', () => ({ listHotelReservations: vi.fn() }));

const catalog = {
  countries: [{ code: 'EG', name: 'Egypt', currency: 'EGP' }],
  cities: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }],
  attractions: [],
};

describe('home recommendations', () => {
  beforeEach(() => {
    vi.mocked(useAuth).mockReturnValue({ user: null, loading: false } as ReturnType<typeof useAuth>);
    vi.mocked(getReferenceCatalog).mockResolvedValue(catalog);
    vi.mocked(searchPublicItineraries).mockRejectedValue(new Error('limit must not be greater than 50'));
    vi.mocked(searchHotels).mockResolvedValue({
      items: [{ id: 'hotel-1', name: 'Nile View Hotel', address: '12 Corniche', city: { city_id: 'cairo', name: 'Cairo' }, country: { code: 'EG', name: 'Egypt' }, description: '', photos: [], starClassification: 4, amenities: [], availableRoomCount: 1 }],
      total: 1, page: 1, limit: 10, totalPages: 1,
      criteria: { country: { code: 'EG', name: 'Egypt' }, checkIn: '2026-12-17', checkOut: '2026-12-18', guests: 1, rooms: 1 },
      filters: { minPrice: null, maxPrice: null, minRating: null, sort: null, order: null },
    });
    vi.mocked(getHotelDetails).mockResolvedValue({
      status: 'found',
      hotel: hotelDetailsFixture({ roomAvailability: { status: 'ready', rooms: [{ id: 'room-1', name: 'King room', price: 150000, currency: 'EGP' }] } }),
    });
    vi.mocked(listItineraries).mockResolvedValue({ items: [], page: 1, limit: 50, total: 0, totalPages: 0 });
    vi.mocked(listHotelReservations).mockResolvedValue({ upcoming: [], past: [], cancelled: [] });
  });

  it('includes a cheaper unrated hotel only in the lowest available prices', async () => {
    const sample = await searchHotels({ countryCode: 'EG', checkIn: '2026-12-17', checkOut: '2026-12-18', guests: 1 });
    vi.mocked(searchHotels).mockResolvedValue({ ...sample, total: 2, items: [
      { ...sample.items[0], nightlyPrice: 245050, currency: 'EGP', averageRating: 4.5, reviewCount: 2 },
      { ...sample.items[0], id: 'hotel-2', name: 'Lantern Rooms', nightlyPrice: 80000, currency: 'EGP', averageRating: null, reviewCount: 0 },
    ] });
    render(<HomeRecommendations />);
    const cheapest = screen.getByRole('region', { name: 'Lowest available prices' });
    expect(await within(cheapest).findByRole('heading', { name: 'Lantern Rooms' })).toBeInTheDocument();
    expect(within(cheapest).getAllByRole('heading', { level: 3 })[0]).toHaveTextContent('Lantern Rooms');
    const rated = screen.getByRole('region', { name: 'Top-rated available stays' });
    expect(within(rated).queryByRole('heading', { name: 'Lantern Rooms' })).not.toBeInTheDocument();
    const formattedPrice = (container: HTMLElement, amount: string) =>
      within(container).getByText((_, element) => element?.tagName === 'P' &&
        element.textContent?.replaceAll('\u00a0', ' ').includes(amount) === true);
    expect(formattedPrice(cheapest, 'EGP 800.00 / night')).toBeInTheDocument();
    expect(formattedPrice(rated, 'EGP 2,450.50 / night')).toBeInTheDocument();
  });

  it('uses the itineraries endpoint maximum and still loads hotel recommendations if it fails', async () => {
    render(<HomeRecommendations />);

    expect(await screen.findByRole('heading', { name: 'Destination recommendations unavailable' })).toBeInTheDocument();
    expect(await screen.findAllByRole('heading', { name: 'Nile View Hotel' })).toHaveLength(2);
    expect(screen.getByText(/Rated 4\.5 from 2 reviews/)).toBeInTheDocument();
    expect(searchPublicItineraries).toHaveBeenCalledWith({ page: 1, limit: 50 });
    expect(searchHotels).toHaveBeenCalledWith(expect.objectContaining({ countryCode: 'EG', guests: 1, rooms: 1 }));
  });
  it('bounds hotel recommendation searches when the reference catalog has many countries', async () => {
    vi.mocked(searchHotels).mockClear();
    vi.mocked(getReferenceCatalog).mockResolvedValue({
      ...catalog,
      countries: Array.from({ length: 24 }, (_, index) => ({
        code: `C${String(index).padStart(2, '0')}`,
        name: `Country ${index}`,
        currency: 'USD',
      })),
    });
    render(<HomeRecommendations />);
    await screen.findAllByRole('heading', { name: 'Nile View Hotel' });
    expect(searchHotels).toHaveBeenCalledTimes(8);
  });
  it('queries the saved city and falls back to bookable stays if none match it', async () => {
    vi.mocked(useAuth).mockReturnValue({ user: { role: 'Registered User' }, loading: false } as ReturnType<typeof useAuth>);
    vi.mocked(getReferenceCatalog).mockResolvedValue({
      ...catalog, cities: [...catalog.cities, { city_id: 'luxor', name: 'Luxor', country_code: 'EG' }],
    });
    const page = await listItineraries(1, 50);
    vi.mocked(listItineraries).mockResolvedValue({ ...page, items: [{ cityIds: ['luxor'] }] } as typeof page);
    render(<HomeRecommendations />);
    const personalized = await screen.findByRole('region', { name: 'Recommended for you' });
    expect(within(personalized).getByText('Available stays elsewhere in Egypt.')).toBeInTheDocument();
    expect(within(personalized).getByRole('heading', { name: 'Nile View Hotel' })).toBeInTheDocument();
    expect(searchHotels).toHaveBeenCalledWith(expect.objectContaining({ cityId: 'luxor', countryCode: 'EG' }));
  });

});
