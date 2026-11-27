import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getCurrentUser } from '../../../lib/api/session';
import ManageHotelPage from './page';

vi.mock('../../../lib/api/session', () => ({ getCurrentUser: vi.fn() }));
vi.mock('../../../features/hotels/hotel-manager', () => ({
  HotelManager: ({ hotelId }: { hotelId: string }) => <div>Managing {hotelId}</div>,
}));
vi.mock('next/server', () => ({ connection: vi.fn(async () => undefined) }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

const currentUser = vi.mocked(getCurrentUser);

describe('Assigned hotel page', () => {
  beforeEach(() => currentUser.mockReset());

  it('asks a signed-out visitor to sign in and does not open a hotel from the address', async () => {
    currentUser.mockResolvedValue(null);
    render(await ManageHotelPage());
    expect(screen.getByRole('heading', { name: 'Sign in required' })).toBeInTheDocument();
    expect(screen.queryByText(/Managing/)).not.toBeInTheDocument();
  });

  it('rejects a role that is not a hotel moderator', async () => {
    currentUser.mockResolvedValue({ id: 'user-1', name: 'Ada', email: 'ada@example.com', role: 'Registered User', mustChangePassword: false });
    render(await ManageHotelPage());
    expect(screen.getByRole('alert')).toHaveTextContent('Only a hotel moderator can open the assigned property');
  });

  it('rejects a moderator with no assigned hotel', async () => {
    currentUser.mockResolvedValue({ id: 'user-1', name: 'Ada', email: 'ada@example.com', role: 'Hotel Moderator', mustChangePassword: false, assignedProviderId: null });
    render(await ManageHotelPage());
    expect(screen.getByRole('alert')).toHaveTextContent('No hotel is assigned to this account');
  });

  it('opens only the hotel id stored on the account', async () => {
    currentUser.mockResolvedValue({
      id: 'user-1',
      name: 'Ada',
      email: 'ada@example.com',
      role: 'Hotel Moderator',
      mustChangePassword: false,
      assignedProviderId: 'hotel-assigned',
    });
    render(await ManageHotelPage());
    expect(screen.getByText('Managing hotel-assigned')).toBeInTheDocument();
  });
});
