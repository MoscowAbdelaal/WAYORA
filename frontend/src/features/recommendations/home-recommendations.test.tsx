import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hotelDetailsFixture } from '../hotels/hotel-details.fixture';
import { HomeRecommendations } from './home-recommendations';
import { getReferenceCatalog } from '../../lib/api/reference-data';
import { listItineraries, searchPublicItineraries } from '../../lib/api/itineraries';
import { getHotelDetails, searchHotels } from '../../lib/api/hotels';
import { listHotelReservations } from '../../lib/api/hotel-reservations';

vi.mock('next/link', () => ({ default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('../../components/auth/auth-provider', () => ({ useAuth: () => ({ user: null, loading: false }) }));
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

  it('uses the itineraries endpoint maximum and still loads hotel recommendations if it fails', async () => {
    render(<HomeRecommendations />);

    expect(await screen.findByRole('heading', { name: 'Destination recommendations unavailable' })).toBeInTheDocument();
    expect(await screen.findAllByRole('heading', { name: 'Nile View Hotel' })).toHaveLength(2);
    expect(screen.getByText(/Rated 4\.5 from 2 reviews/)).toBeInTheDocument();
    expect(searchPublicItineraries).toHaveBeenCalledWith({ page: 1, limit: 50 });
    expect(searchHotels).toHaveBeenCalledWith(expect.objectContaining({ countryCode: 'EG', guests: 1, rooms: 1 }));
  });
});
