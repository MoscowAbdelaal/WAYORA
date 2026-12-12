import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { hotelDetailsFixture } from './hotel-details.fixture';
import { HotelDetailsView } from './hotel-details-view';

vi.mock('next/image', () => ({
  default: ({ alt, src }: { alt: string; src: string }) => <span role="img" aria-label={alt} data-src={src} />,
}));

vi.mock('../reports/reportable-content-action', () => ({
  ReportableContentAction: ({ contentType, contentId, returnPath }: { contentType: string; contentId: string; returnPath: string }) => (
    <div data-testid={`report-${contentId}`} data-content-type={contentType} data-return-path={returnPath} />
  ),
}));

describe('HotelDetailsView reporting', () => {
  it('offers a report action for each review using the review ID and hotel return route', () => {
    render(<HotelDetailsView hotel={hotelDetailsFixture()} />);

    for (const reviewId of ['review-2', 'review-1']) {
      const action = screen.getByTestId(`report-${reviewId}`);
      expect(action).toHaveAttribute('data-content-type', 'review');
      expect(action).toHaveAttribute('data-return-path', '/hotels/6712f8a64ed426807929a321');
    }
  });
});
