import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cancelFlight } from '../../../lib/api/flight-management';
import { CancelFlight } from './cancel-flight';
import { managedFlightFixture } from './managed-flight.fixture';

vi.mock('next/navigation', () => ({ usePathname: () => '/flights/manage/f1' }));
vi.mock('../../../lib/api/flight-management', () => ({ cancelFlight: vi.fn() }));
const cancel = vi.mocked(cancelFlight);
const onCancelled = vi.fn();

function openDialog() {
  render(<CancelFlight flight={managedFlightFixture()} onCancelled={onCancelled} />);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel flight MS985' }));
  return screen.getByRole('alertdialog', { name: 'Cancel flight MS985?' });
}

describe('flight cancellation (FLT-06, GEN-03)', () => {
  beforeEach(() => {
    cancel.mockReset();
    onCancelled.mockReset();
  });

  it('explains the impact in a confirmation dialog before anything is sent', () => {
    const dialog = openDialog();
    expect(within(dialog).getByText(/hidden from search/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Every Confirmed booking will be cancelled with a 100% refund/)).toBeInTheDocument();
    expect(within(dialog).getByText(/pending seat holds will be released/)).toBeInTheDocument();
    expect(within(dialog).getByText(/passengers will receive an in-app notification/)).toBeInTheDocument();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('closes without cancelling when the moderator backs out', () => {
    const dialog = openDialog();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('cancels with the confirmation flag, reports the outcome and refreshes the status', async () => {
    cancel.mockResolvedValue({
      flight: {} as never, cancelledAt: '2030-12-01T10:00:00.000Z', cancelledBookings: 3, refundsRequested: 3, releasedHolds: 1,
      notifications: { sent: 3, failed: 0 },
    });
    fireEvent.click(within(openDialog()).getByRole('button', { name: 'Confirm action' }));
    expect(await screen.findByRole('heading', { name: 'Flight MS985 cancelled' })).toBeInTheDocument();
    expect(screen.getByText(/3 bookings were cancelled, 3 refunds were requested and 1 pending hold was released. 3 passengers were notified./)).toBeInTheDocument();
    expect(cancel).toHaveBeenCalledWith('f1');
    expect(onCancelled).toHaveBeenCalled();
  });

  it('explains a 409 (already cancelled or departed) and offers a refresh', async () => {
    cancel.mockRejectedValue({ statusCode: 409, message: 'Only Scheduled flights can be cancelled; this flight is Cancelled' });
    fireEvent.click(within(openDialog()).getByRole('button', { name: 'Confirm action' }));
    expect(await screen.findByRole('heading', { name: 'The flight changed since you loaded it' })).toBeInTheDocument();
    expect(screen.getByText(/this flight is Cancelled/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh flight' }));
    expect(onCancelled).toHaveBeenCalled();
  });
});
