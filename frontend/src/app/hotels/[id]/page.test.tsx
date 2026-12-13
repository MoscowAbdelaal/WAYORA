import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hotelDetailsFixture } from '../../../features/hotels/hotel-details.fixture';
import { getAvailableRooms, getHotelDetails } from '../../../lib/api/hotels';
import HotelDetailsPage from './page';

vi.mock('../../../lib/api/hotels', () => ({
  getHotelDetails: vi.fn(),
  getAvailableRooms: vi.fn(),
  listHotelReviews: vi.fn().mockResolvedValue({ averageRating: 4.5, reviewCount: 2, items: [], total: 2, page: 1, limit: 10, totalPages: 1 }),
}));
vi.mock('../../../components/auth/auth-provider', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('next/server', () => ({ connection: vi.fn(async () => undefined) }));
vi.mock('next/navigation', () => ({
  notFound: vi.fn(() => {
    throw new Error('NEXT_HTTP_ERROR_FALLBACK;404');
  }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock('../../../features/reports/reportable-content-action', () => ({
  ReportableContentAction: () => null,
}));

const loadHotel = vi.mocked(getHotelDetails);
const loadRooms = vi.mocked(getAvailableRooms);
const renderPage = async (
  id = '6712f8a64ed426807929a321',
  search: Record<string, string> = {},
) => render(await HotelDetailsPage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(search) }));

describe('Hotel details page (HTL-02)', () => {
  beforeEach(() => {
    loadHotel.mockReset();
    loadRooms.mockReset();
    loadRooms.mockResolvedValue({ checkIn: '2026-12-01', checkOut: '2026-12-04', nights: 3, rooms: [] });
  });

  it('loads the hotel and optional stay dates from the route', async () => {
    loadHotel.mockResolvedValue({ status: 'found', hotel: hotelDetailsFixture() });
    await renderPage('hotel 1', { checkIn: '2026-12-01', checkOut: '2026-12-04' });
    expect(loadHotel).toHaveBeenCalledWith('hotel 1', { checkIn: '2026-12-01', checkOut: '2026-12-04' });
    expect(loadRooms).toHaveBeenCalledWith('hotel 1', { checkIn: '2026-12-01', checkOut: '2026-12-04' });
  });

  it('keeps the search criteria and offers reservation only for rooms free on those dates', async () => {
    loadHotel.mockResolvedValue({ status: 'found', hotel: hotelDetailsFixture() });
    loadRooms.mockResolvedValue({
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      nights: 3,
      rooms: [{ id: 'room-9', name: 'Garden Room', type: 'Double', beds: 1, maxOccupancy: 2, pricePerNight: 18000, currency: 'EGP', totalStayPrice: 54000 }],
    });
    await renderPage('hotel 1', {
      checkIn: '2026-12-01',
      checkOut: '2026-12-04',
      guests: '2',
      rooms: '1',
      cityId: 'cairo',
      minPrice: '10000',
      sort: 'price',
      order: 'asc',
    });

    expect(screen.getByRole('link', { name: '← Back to search results' })).toHaveAttribute(
      'href',
      '/hotels/search?cityId=cairo&checkIn=2026-12-01&checkOut=2026-12-04&guests=2&rooms=1&minPrice=10000&sort=price&order=asc',
    );
    expect(screen.getByText(/^EGP\s+180\.00 per night$/)).toBeInTheDocument();
    expect(screen.getByText(/^EGP\s+540\.00 for the stay$/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Continue to reservation' })).toHaveAttribute(
      'href',
      '/hotel-bookings/new?hotelId=6712f8a64ed426807929a321&checkIn=2026-12-01&checkOut=2026-12-04&guests=2&rooms=1&roomId=room-9',
    );
    expect(screen.queryByText('Nile Suite')).not.toBeInTheDocument();
  });

  it('does not list rooms as available when the dated availability check fails', async () => {
    loadHotel.mockResolvedValue({
      status: 'found',
      hotel: hotelDetailsFixture({
        roomAvailability: {
          status: 'ready',
          checkIn: '2026-12-01',
          checkOut: '2026-12-04',
          rooms: [{ id: 'room-1', name: 'Nile Suite', type: 'Suite', beds: 1, maxOccupancy: 2 }],
        },
      }),
    });
    loadRooms.mockRejectedValue({ statusCode: 400, message: 'checkOut must be after checkIn' });
    await renderPage('hotel 1', { checkIn: '2026-12-01', checkOut: '2026-12-04' });
    expect(screen.getByRole('alert')).toHaveTextContent('checkOut must be after checkIn');
    expect(screen.queryByText('Nile Suite')).not.toBeInTheDocument();
  });

  it('shows the profile, photos, stars, amenities, times, policy and reviews', async () => {
    loadHotel.mockResolvedValue({ status: 'found', hotel: hotelDetailsFixture() });
    await renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'Nile View Hotel' })).toBeInTheDocument();
    expect(screen.getByText('Cairo, Egypt')).toBeInTheDocument();
    expect(screen.getByText('12 Corniche El Nil')).toBeInTheDocument();
    expect(screen.getByText('4-star hotel')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: 'Nile View Hotel photo' })).toHaveAttribute('src', 'https://cdn.example.com/nile.png');
    expect(screen.getByText('A riverside hotel near downtown Cairo.')).toBeInTheDocument();
    expect(screen.getByText('Wi-Fi')).toBeInTheDocument();
    expect(screen.getByText('Pool')).toBeInTheDocument();
    expect(screen.getByText('15:00')).toBeInTheDocument();
    expect(screen.getByText('11:00')).toBeInTheDocument();
    expect(screen.getByText('7 days or more before check-in: 50% refund')).toBeInTheDocument();
    expect(screen.getByText('Any time before check-in: no refund')).toBeInTheDocument();
    expect(screen.getByText('4.5 out of 5 from 2 reviews')).toBeInTheDocument();
    expect(screen.getByText('Excellent location')).toBeInTheDocument();
    expect(screen.getByText('Add check-in and check-out dates to see rooms available for the whole stay.')).toBeInTheDocument();
  });

  it('stays usable when optional information and dates are missing', async () => {
    loadHotel.mockResolvedValue({
      status: 'found',
      hotel: hotelDetailsFixture({
        photos: [],
        description: '',
        amenities: [],
        checkInTime: null,
        checkOutTime: null,
        cancellationPolicy: { configured: false, tiers: [] },
        averageRating: null,
        reviewCount: 0,
        reviews: [],
        roomAvailability: { status: 'dates-required' },
      }),
    });
    await renderPage();

    expect(screen.getByText('No photos have been added yet.')).toBeInTheDocument();
    expect(screen.getByText('No description has been added yet.')).toBeInTheDocument();
    expect(screen.getByText('No amenities have been listed yet.')).toBeInTheDocument();
    expect(screen.getAllByText('Not set yet')).toHaveLength(2);
    expect(screen.getByText('This hotel has not set a cancellation policy yet.')).toBeInTheDocument();
    expect(screen.getByText('No reviews yet')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Nile View Hotel' })).toBeInTheDocument();
  });

  it('lists rooms returned for the full stay and explains when none are free', async () => {
    loadHotel.mockResolvedValue({
      status: 'found',
      hotel: hotelDetailsFixture({
        roomAvailability: {
          status: 'ready',
          checkIn: '2026-12-01',
          checkOut: '2026-12-04',
          rooms: [{ id: 'room-1', name: 'Nile Suite', type: 'Suite', beds: 1, maxOccupancy: 2 }],
        },
      }),
    });
    await renderPage();
    expect(screen.getByText('Nile Suite')).toBeInTheDocument();
    expect(screen.getByText('Suite · 1 bed · up to 2 guests')).toBeInTheDocument();

    loadHotel.mockResolvedValue({
      status: 'found',
      hotel: hotelDetailsFixture({
        roomAvailability: { status: 'ready', checkIn: '2026-12-01', checkOut: '2026-12-04', rooms: [] },
      }),
    });
    await renderPage();
    expect(screen.getByText('No rooms are available for the full stay from 1 Dec 2026 to 4 Dec 2026.')).toBeInTheDocument();
  });

  it('keeps the hotel visible when the stay dates are rejected', async () => {
    loadHotel.mockResolvedValue({
      status: 'found',
      hotel: hotelDetailsFixture(),
      dateError: 'checkOut must be after checkIn',
    });
    await renderPage();
    expect(screen.getByRole('heading', { name: 'Nile View Hotel' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('checkOut must be after checkIn');
  });

  it('renders the not-found state for an unknown hotel', async () => {
    const { notFound } = await import('next/navigation');
    loadHotel.mockResolvedValue({ status: 'not-found' });
    await expect(renderPage('missing')).rejects.toThrow('NEXT_HTTP_ERROR_FALLBACK;404');
    expect(notFound).toHaveBeenCalled();
  });

  it('lets other failures reach the error boundary', async () => {
    loadHotel.mockRejectedValue({ statusCode: 503, message: 'Service Unavailable' });
    await expect(renderPage()).rejects.toMatchObject({ statusCode: 503 });
  });
});
