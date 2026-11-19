import { fireEvent, render, screen } from '@testing-library/react';
import type { AnchorHTMLAttributes } from 'react';
import { describe, expect, it, vi } from 'vitest';
import HotelDetailsError from './error';
import HotelDetailsLoading from './loading';
import HotelNotFound from './not-found';

vi.mock('next/link', () => ({
  default: ({ href, children, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

describe('Hotel details route states (HTL-02)', () => {
  it('shows a loading state', () => {
    render(<HotelDetailsLoading />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading hotel details…');
  });

  it('shows an error state that can retry', () => {
    const reset = vi.fn();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<HotelDetailsError error={new Error('fetch failed')} reset={reset} />);

    expect(screen.getByRole('alert')).toHaveTextContent("We couldn't load this hotel");
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(reset).toHaveBeenCalledTimes(1);
    consoleError.mockRestore();
  });

  it('shows a not-found state with a way back', () => {
    render(<HotelNotFound />);
    expect(screen.getByRole('heading', { name: 'Hotel not found' })).toBeInTheDocument();
    expect(screen.getByText(/not a valid hotel id/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to home' })).toHaveAttribute('href', '/');
  });
});
