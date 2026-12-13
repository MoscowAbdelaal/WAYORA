import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PublicItineraryDetailView } from './public-itinerary-detail-view';
import type { PublicItineraryDetail } from '../../types/itineraries';

const mocks = vi.hoisted(() => ({ get: vi.fn(), clone: vi.fn(), push: vi.fn(), user: null as { id: string } | null }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('../../components/auth/auth-provider', () => ({ useAuth: () => ({ user: mocks.user, loading: false }) }));
vi.mock('../../lib/api/itineraries', () => ({
  getPublicItinerary: (...args: unknown[]) => mocks.get(...args),
  cloneItinerary: (...args: unknown[]) => mocks.clone(...args),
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
    mocks.clone.mockReset();
    mocks.push.mockReset();
    mocks.user = null;
  });

  it('offers a report action for the public itinerary ID and preserves its detail route', async () => {
    render(<PublicItineraryDetailView id="itinerary-1" />);

    const action = await screen.findByTestId('report-itinerary');
    expect(action).toHaveAttribute('data-content-type', 'itinerary');
    expect(action).toHaveAttribute('data-content-id', 'itinerary-1');
    expect(action).toHaveAttribute('data-return-path', '/itineraries/explore/itinerary-1');
  });

  it('keeps the read-only notice compact and places visitor actions below the shared budget', async () => {
    render(<PublicItineraryDetailView id="itinerary-1" />);

    const notice = await screen.findByRole('note');
    expect(notice).toHaveTextContent('Public read-only itinerary.');
    expect(notice).toHaveClass('px-3', 'py-2');
    const sidebar = screen.getByRole('complementary');
    expect(sidebar.querySelector('[data-testid="report-itinerary"]')).toBeInTheDocument();
    expect(within(sidebar).getByRole('link', { name: 'Sign in to save' })).toBeInTheDocument();
    expect(sidebar.children[0]).toHaveTextContent('Shared budget');
    expect(sidebar.children[1]).toContainElement(sidebar.querySelector('[data-testid="report-itinerary"]'));
  });

  it('lets a signed-in viewer clone the public trip into their private itineraries', async () => {
    mocks.user = { id: 'viewer-1' };
    mocks.clone.mockResolvedValue({ _id: 'clone-1' });
    render(<PublicItineraryDetailView id="itinerary-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Clone to my itineraries' }));

    await vi.waitFor(() => expect(mocks.clone).toHaveBeenCalledWith('itinerary-1'));
    await vi.waitFor(() => expect(mocks.push).toHaveBeenCalledWith('/itineraries/clone-1'));
  });
});
