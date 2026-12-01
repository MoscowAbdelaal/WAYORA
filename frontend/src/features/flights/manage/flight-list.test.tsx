import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listMyFlights } from '../../../lib/api/flight-management';
import { FlightList } from './flight-list';
import { managedPageFixture } from './managed-flight.fixture';

vi.mock('../../../lib/api/flight-management', () => ({ listMyFlights: vi.fn() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/flights/manage' }));
const list = vi.mocked(listMyFlights);

describe("moderator's flight list (GEN-04, GEN-05, FLT-30)", () => {
  beforeEach(() => list.mockReset());

  it('loads the requested page and shows number, route, local times, cabins and status', async () => {
    list.mockResolvedValue(managedPageFixture());
    render(<FlightList page={1} />);
    await screen.findByRole('list', { name: 'Flights' });
    expect(list).toHaveBeenCalledWith(1);
    const first = screen.getByRole('heading', { name: 'MS985 · CAI → LHR' }).closest('li') as HTMLElement;
    expect(within(first).getByLabelText('Status: Scheduled')).toBeInTheDocument();
    expect(within(first).getByText('Thu, 5 Dec 2030, 12:00')).toBeInTheDocument();
    expect(within(first).getByText('Local time at CAI (Africa/Cairo, UTC+02:00)')).toBeInTheDocument();
    expect(within(first).getByText('Economy: EGP 450.50, 5 of 10 seats free')).toBeInTheDocument();
    expect(within(first).getByRole('link', { name: 'Manage flight MS985' })).toHaveAttribute('href', '/flights/manage/f1');
    const cancelled = screen.getByRole('heading', { name: 'MS986 · CAI → LHR' }).closest('li') as HTMLElement;
    expect(within(cancelled).getByLabelText('Status: Cancelled')).toBeInTheDocument();
    expect(within(cancelled).getByRole('link', { name: 'View flight MS986' })).toBeInTheDocument();
    expect(within(cancelled).getByText(/No cabins yet/)).toBeInTheDocument();
  });

  it('paginates by the backend page count', async () => {
    list.mockResolvedValue(managedPageFixture({ page: 2, totalPages: 2 }));
    render(<FlightList page={2} />);
    const pager = await screen.findByRole('navigation', { name: 'Flight list pages' });
    expect(within(pager).getByRole('link', { name: 'Previous page' })).toHaveAttribute('href', '/flights/manage');
    expect(within(pager).getByText(/\(12 flights\)/)).toBeInTheDocument();
  });

  it('shows a friendly empty state with a way to create a flight', async () => {
    list.mockResolvedValue(managedPageFixture({ items: [], total: 0, totalPages: 0 }));
    render(<FlightList page={1} />);
    expect(await screen.findByRole('heading', { name: 'No flights yet' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create a flight' })).toHaveAttribute('href', '/flights/manage/new');
  });

  it('shows access denied for a 403 and retries other failures', async () => {
    list.mockRejectedValueOnce({ statusCode: 403, message: 'Your moderator account is not assigned to an airline' });
    const { unmount } = render(<FlightList page={1} />);
    expect(await screen.findByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
    expect(screen.getByText('Your moderator account is not assigned to an airline')).toBeInTheDocument();
    unmount();

    list.mockRejectedValueOnce({ statusCode: 503, message: 'Flight management is unavailable' }).mockResolvedValueOnce(managedPageFixture());
    render(<FlightList page={1} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'MS985 · CAI → LHR' })).toBeInTheDocument();
  });
});
