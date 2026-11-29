import { fireEvent, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { describe, expect, it, vi } from 'vitest';
import FlightDetailsError from './error';
import FlightDetailsLoading from './loading';
import FlightNotFound from './not-found';

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

describe('Flight details route states (FLT-17)', () => {
  it('shows a loading state', () => {
    render(<FlightDetailsLoading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading flight details…');
  });

  it('shows an error state that can retry', () => {
    const retry = vi.fn();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<FlightDetailsError error={new Error('fetch failed')} retry={retry} />);

    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't load this flight");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });

  it('shows a not-found state with a way back', () => {
    render(<FlightNotFound />);
    expect(screen.getByRole('heading', { name: 'Flight not found' })).toBeInTheDocument();
    expect(screen.getByText(/no longer available for booking/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Search flights' })).toHaveAttribute('href', '/flights/search');
  });
});
