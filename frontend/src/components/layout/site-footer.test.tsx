import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SiteFooter } from './site-footer';

describe('SiteFooter', () => {
  it('uses the WAYORA brand line without university or course text', () => {
    render(<SiteFooter />);

    expect(screen.getByText('WAYORA')).toBeInTheDocument();
    expect(screen.getByText(/A good trip starts before takeoff\./)).toBeInTheDocument();
    expect(screen.queryByText(/German International University|Software Project I|Winter 2026/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Terms & Conditions' })).toHaveAttribute('href', '/terms');
    expect(screen.getByRole('link', { name: 'Privacy Policy' })).toHaveAttribute('href', '/privacy');
  });
});
