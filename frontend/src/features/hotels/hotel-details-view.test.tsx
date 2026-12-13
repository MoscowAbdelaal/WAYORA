import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hotelDetailsFixture } from './hotel-details.fixture';
import { HotelDetailsView } from './hotel-details-view';
import { listHotelReviews } from '../../lib/api/hotels';

vi.mock('../../lib/api/hotels', () => ({ listHotelReviews: vi.fn() }));
vi.mock('../../components/auth/auth-provider', () => ({ useAuth: () => ({ user: null }) }));

vi.mock('next/image', () => ({
  default: ({ alt, src }: { alt: string; src: string }) => <span role="img" aria-label={alt} data-src={src} />,
}));

vi.mock('../reports/reportable-content-action', () => ({
  ReportableContentAction: ({ contentType, contentId, returnPath }: { contentType: string; contentId: string; returnPath: string }) => (
    <div data-testid={`report-${contentId}`} data-content-type={contentType} data-return-path={returnPath} />
  ),
}));

describe('HotelDetailsView reporting', () => {
  beforeEach(() => {
    vi.mocked(listHotelReviews).mockResolvedValue({
      averageRating: 4.5,
      reviewCount: 2,
      items: hotelDetailsFixture().reviews,
      total: 2,
      page: 1,
      limit: 10,
      totalPages: 1,
    });
  });

  it('shows public review author labels', () => {
    render(<HotelDetailsView hotel={hotelDetailsFixture({ reviews: [{ id: 'review-2', authorName: 'Deleted user', rating: 5, text: 'Retained review', createdAt: '2026-11-02T10:00:00.000Z' }] })} />);

    expect(screen.getByText('Deleted user')).toBeInTheDocument();
  });

  it('offers a report action for each review using the review ID and hotel return route', () => {
    render(<HotelDetailsView hotel={hotelDetailsFixture()} />);

    for (const reviewId of ['review-2', 'review-1']) {
      const action = screen.getByTestId(`report-${reviewId}`);
      expect(action).toHaveAttribute('data-content-type', 'review');
      expect(action).toHaveAttribute('data-return-path', '/hotels/6712f8a64ed426807929a321');
    }
  });

  it('shows date validation next to the invalid stay field', () => {
    render(<HotelDetailsView hotel={hotelDetailsFixture()} dateFieldErrors={{ checkOut: 'Check-out must be after check-in.' }} />);
    expect(screen.getByLabelText('Check-out date')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Check-out must be after check-in.')).toBeInTheDocument();
  });

  it('paginates more than ten available rooms on hotel details', async () => {
    const rooms = Array.from({ length: 11 }, (_, index) => ({ id: `room-${index + 1}`, name: `Room ${index + 1}`, type: 'Suite', beds: 2, maxOccupancy: 3, price: 1000, currency: 'EGP' }));
    render(<HotelDetailsView hotel={hotelDetailsFixture({ roomAvailability: { status: 'ready', checkIn: '2027-01-01', checkOut: '2027-01-02', rooms } })} />);

    expect(screen.getByText('Room 1')).toBeInTheDocument();
    expect(screen.queryByText('Room 11')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Room 11')).toBeInTheDocument();
    expect(screen.queryByText('Room 1')).not.toBeInTheDocument();
  });

  it('formats the per-night and full-stay prices before room selection', () => {
    const rooms = [{ id: 'room-1', name: 'River room', type: 'Suite', beds: 1, maxOccupancy: 2,
      pricePerNight: 245050, currency: 'EGP', totalStayPrice: 490100 }];
    render(<HotelDetailsView hotel={hotelDetailsFixture()} stayRooms={{ checkIn: '2027-01-01', checkOut: '2027-01-03', nights: 2, rooms }} />);
    expect(screen.getByText(/From EGP\s+2,450\.50 per night for these dates/)).toBeInTheDocument();
    expect(screen.getByText(/^EGP\s+2,450\.50 per night$/)).toBeInTheDocument();
    expect(screen.getByText(/4,901\.00 for the stay/)).toBeInTheDocument();
  });

  it('paginates more than ten dated room offers', async () => {
    const rooms = Array.from({ length: 11 }, (_, index) => ({ id: `room-${index + 1}`, name: `Room ${index + 1}`, type: 'Suite', beds: 2, maxOccupancy: 3, pricePerNight: 1000, currency: 'EGP', totalStayPrice: 1000 }));
    render(<HotelDetailsView hotel={hotelDetailsFixture()} stayRooms={{ checkIn: '2027-01-01', checkOut: '2027-01-02', nights: 1, rooms }} />);

    expect(screen.getByText('Room 1')).toBeInTheDocument();
    expect(screen.queryByText('Room 11')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Room 11')).toBeInTheDocument();
    expect(screen.queryByText('Room 1')).not.toBeInTheDocument();
  });
});
