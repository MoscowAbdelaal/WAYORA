import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicItineraryDetailView } from './public-itinerary-detail-view';
import type { PublicItineraryDetail } from '../../types/itineraries';

const mocks = vi.hoisted(() => ({ get: vi.fn(), push: vi.fn(), user: null }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('../../components/auth/auth-provider', () => ({ useAuth: () => ({ user: mocks.user, loading: false }) }));
vi.mock('../../lib/api/itineraries', () => ({
  getPublicItinerary: (...args: unknown[]) => mocks.get(...args),
  cloneItinerary: vi.fn(),
}));
vi.mock('../reports/reportable-content-action', () => ({
  ReportableContentAction: ({ contentType, contentId, returnPath }: { contentType: string; contentId: string; returnPath: string }) => (
    <div data-testid="report-itinerary" data-content-type={contentType} data-content-id={contentId} data-return-path={returnPath} />
  ),
}));

const itinerary: PublicItineraryDetail = {
  _id: 'itinerary-1',
  title: 'Cairo weekend',
  countries: [{ code: 'EG', name: 'Egypt' }],
  cities: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }],
  cityIds: ['cairo'],
  startDate: '2026-12-01',
  numberOfDays: 1,
  visibility: 'Public',
  days: [{
    _id: 'day-1', cityId: 'cairo', notes: '', dayNumber: 1, date: '2026-12-01',
    city: { city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, activities: [], budgetEntries: [],
  }],
  transportCosts: [],
  cityGroups: [],
  createdAt: '2026-11-01T00:00:00.000Z',
  updatedAt: '2026-11-01T00:00:00.000Z',
  author: { _id: 'author-1', name: 'Traveler' },
  budget: { status: 'complete', byCurrency: [], unresolvedCosts: [], days: [] },
};

describe('PublicItineraryDetailView reporting', () => {
  beforeEach(() => {
    mocks.get.mockReset().mockResolvedValue(itinerary);
    mocks.push.mockReset();
  });

  it('offers a report action for the public itinerary ID and preserves its detail route', async () => {
    render(<PublicItineraryDetailView id="itinerary-1" />);

    const action = await screen.findByTestId('report-itinerary');
    expect(action).toHaveAttribute('data-content-type', 'itinerary');
    expect(action).toHaveAttribute('data-content-id', 'itinerary-1');
    expect(action).toHaveAttribute('data-return-path', '/itineraries/explore/itinerary-1');
  });
});
