import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Home from './page';
import { Button } from '../components/ui/button';
import { StatusBadge } from '../components/ui/status-badge';
import { EmptyState } from '../components/ui/empty-state';

vi.mock('../features/itineraries/home-featured-itineraries', () => ({ HomeFeaturedItineraries: () => <div data-testid="featured-itineraries" /> }));
vi.mock('../features/recommendations/home-recommendations', () => ({ HomeRecommendations: () => <div data-testid="home-recommendations" /> }));

describe('Platform usability & principal workflows (GEN-15)', () => {
  it('renders the travel landing page with current routes and real-data section', () => {
    render(<Home />);

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'A good trip starts before takeoff.',
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Search flights' })).toHaveAttribute('href', '/flights/search');
    expect(screen.getByRole('link', { name: 'Explore itineraries' })).toHaveAttribute('href', '/itineraries/explore');
    expect(screen.getByRole('heading', { level: 2, name: 'Start with the piece you know.' })).toBeInTheDocument();
    expect(screen.getByTestId('featured-itineraries')).toBeInTheDocument();
    expect(screen.getByTestId('home-recommendations')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Know what happens at each step.' })).toBeInTheDocument();
  });

  it('defaults Button type to "button" to prevent accidental form submissions and sets aria-busy when loading', () => {
    const { rerender } = render(<Button>Save draft</Button>);
    const button = screen.getByRole('button', { name: 'Save draft' });
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('aria-busy', 'false');

    rerender(
      <Button type="submit" isLoading>
        Publishing…
      </Button>,
    );
    const submitButton = screen.getByRole('button', { name: 'Publishing…' });
    expect(submitButton).toHaveAttribute('type', 'submit');
    expect(submitButton).toHaveAttribute('aria-busy', 'true');
    expect(submitButton).toBeDisabled();
  });

  it('applies consistent semantic styling across Flight, Booking, Account, Blog, and Itinerary statuses', () => {
    const { rerender } = render(<StatusBadge status="Published" />);
    expect(screen.getByText('Published').className).toContain('emerald');

    rerender(<StatusBadge status="Public" />);
    expect(screen.getByText('Public').className).toContain('emerald');

    rerender(<StatusBadge status="Draft" />);
    expect(screen.getByText('Draft').className).toContain('amber');

    rerender(<StatusBadge status="Deactivated" />);
    expect(screen.getByText('Deactivated').className).toContain('red');

    rerender(<StatusBadge status="Private" />);
    expect(screen.getByText('Private').className).toContain('zinc');
  });

  it('renders EmptyState primary action button with explicit type="button"', () => {
    const onAction = vi.fn();
    render(
      <EmptyState
        title="No posts found"
        description="Try another keyword or tag."
        actionText="Clear filters"
        onAction={onAction}
      />,
    );
    const button = screen.getByRole('button', { name: 'Clear filters' });
    expect(button).toHaveAttribute('type', 'button');
    fireEvent.click(button);
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
