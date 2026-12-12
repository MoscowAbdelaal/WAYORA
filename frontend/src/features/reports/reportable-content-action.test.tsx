import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ReportableContentAction } from './reportable-content-action';

const mocks = vi.hoisted(() => ({
  user: null as null | { id: string; role: string },
  loading: false,
  submit: vi.fn(),
}));

vi.mock('../../components/auth/auth-provider', () => ({
  useAuth: () => ({ user: mocks.user, loading: mocks.loading }),
}));

vi.mock('../../lib/api/reports', () => ({
  submitContentReport: (...args: unknown[]) => mocks.submit(...args),
}));

describe('ReportableContentAction', () => {
  beforeEach(() => {
    mocks.user = { id: 'traveler-1', role: 'Registered User' };
    mocks.loading = false;
    mocks.submit.mockReset().mockResolvedValue({ id: 'report-1' });
  });

  it.each([
    ['review', 'review-1', '/hotels/hotel-1'],
    ['itinerary', 'itinerary-1', '/itineraries/explore/itinerary-1'],
  ] as const)('lets a registered user report a %s', async (contentType, contentId, returnPath) => {
    render(<ReportableContentAction contentType={contentType} contentId={contentId} returnPath={returnPath} />);

    fireEvent.click(screen.getByRole('button', { name: `Report ${contentType}` }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));

    expect(await screen.findByText(/moderation team has received your report/i)).toBeInTheDocument();
    expect(mocks.submit).toHaveBeenCalledWith({
      contentType,
      contentId,
      reason: 'Spam or misleading promotion',
    });
  });

  it('offers guests a login link back to the content', async () => {
    mocks.user = null;
    render(<ReportableContentAction contentType="review" contentId="review-1" returnPath="/hotels/hotel-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Report review' }));

    expect(await screen.findByRole('link', { name: 'Sign in to continue' })).toHaveAttribute(
      'href',
      '/login?next=%2Fhotels%2Fhotel-1',
    );
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it('shows the backend duplicate response without retrying or claiming a new report', async () => {
    mocks.submit.mockRejectedValueOnce({ statusCode: 409, message: 'You have already reported this content' });
    render(<ReportableContentAction contentType="itinerary" contentId="itinerary-1" returnPath="/itineraries/explore/itinerary-1" />);

    fireEvent.click(screen.getByRole('button', { name: 'Report itinerary' }));
    fireEvent.click(screen.getByRole('button', { name: 'Submit report' }));

    expect(await screen.findByText('Already reported')).toBeInTheDocument();
    expect(mocks.submit).toHaveBeenCalledTimes(1);
  });

  it('does not expose a reporting action to administrator or moderator accounts', () => {
    mocks.user = { id: 'staff-1', role: 'Administrator' };
    const { rerender } = render(<ReportableContentAction contentType="review" contentId="review-1" returnPath="/hotels/hotel-1" />);
    expect(screen.queryByRole('button', { name: 'Report review' })).not.toBeInTheDocument();

    mocks.user = { id: 'staff-2', role: 'Hotel Moderator' };
    rerender(<ReportableContentAction contentType="itinerary" contentId="itinerary-1" returnPath="/itineraries/explore/itinerary-1" />);
    expect(screen.queryByRole('button', { name: 'Report itinerary' })).not.toBeInTheDocument();
  });

  it('waits for auth restoration before showing an action', () => {
    mocks.loading = true;
    render(<ReportableContentAction contentType="review" contentId="review-1" returnPath="/hotels/hotel-1" />);
    expect(screen.queryByRole('button', { name: 'Report review' })).not.toBeInTheDocument();
  });
});
