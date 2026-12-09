import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../../components/auth/auth-provider';
import { getAirlineBaggagePolicy, getCancellationPolicy, saveAirlineBaggagePolicy, saveCancellationPolicy } from '../../../lib/api/flight-management';
import { AirlinePolicies } from './airline-policies';

vi.mock('next/navigation', () => ({ usePathname: () => '/flights/manage/policies' }));
vi.mock('../../../components/auth/auth-provider', () => ({ useAuth: vi.fn() }));
vi.mock('../../../lib/api/flight-management', () => ({
  getCancellationPolicy: vi.fn(),
  getAirlineBaggagePolicy: vi.fn(),
  saveCancellationPolicy: vi.fn(),
  saveAirlineBaggagePolicy: vi.fn(),
}));
const session = (assignedProviderId: string | null) =>
  vi.mocked(useAuth).mockReturnValue({ user: { id: 'u', role: 'Airline Moderator', assignedProviderId }, loading: false } as ReturnType<typeof useAuth>);

describe('airline policies (FLT-08, FLT-09)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session('a1');
    vi.mocked(getCancellationPolicy).mockResolvedValue({ airlineId: 'a1', configured: true, version: 2, tiers: [{ daysBeforeDeparture: 7, refundPercentage: 25 }, { daysBeforeDeparture: 30, refundPercentage: 100 }], updatedAt: null });
    vi.mocked(getAirlineBaggagePolicy).mockResolvedValue({ airlineId: 'a1', configured: true, extraBagPrice: 15000, currency: 'EGP', maxExtraBagsPerPassenger: 2 });
  });

  it("loads the assigned airline's policies and shows them readably", async () => {
    render(<AirlinePolicies />);
    expect(await screen.findByRole('heading', { name: 'Cancellation policy' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Extra baggage default' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/\b[A-Z]{2,5}-\d{2,3}\b/);
    expect(await screen.findByText('30 or more days before departure: 100% refund')).toBeInTheDocument();
    expect(screen.getByText('Less than 7 days before departure: no refund')).toBeInTheDocument();
    expect(screen.getByText('Current default: EGP 150.00 per extra bag, up to 2 per passenger.')).toBeInTheDocument();
    expect(getCancellationPolicy).toHaveBeenCalledWith('a1');
  });

  it('saves the whole tier list after checking duplicates and ranges', async () => {
    vi.mocked(saveCancellationPolicy).mockResolvedValue({ airlineId: 'a1', configured: true, version: 3, tiers: [], updatedAt: null });
    render(<AirlinePolicies />);
    const form = await screen.findByRole('form', { name: 'Edit cancellation tiers' });
    fireEvent.change(within(form).getByLabelText('Tier 2: days before departure'), { target: { value: '30' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save cancellation policy' }));
    expect(within(form).getByText('Each tier needs a different number of days.')).toBeInTheDocument();
    expect(saveCancellationPolicy).not.toHaveBeenCalled();

    fireEvent.change(within(form).getByLabelText('Tier 2: days before departure'), { target: { value: '14' } });
    fireEvent.change(within(form).getByLabelText('Tier 2: refund %'), { target: { value: '50' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Add tier' }));
    fireEvent.change(within(form).getByLabelText('Tier 3: days before departure'), { target: { value: '2' } });
    fireEvent.change(within(form).getByLabelText('Tier 3: refund %'), { target: { value: '120' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save cancellation policy' }));
    expect(within(form).getByText('Refund must be a percentage from 0 to 100.')).toBeInTheDocument();

    fireEvent.change(within(form).getByLabelText('Tier 3: refund %'), { target: { value: '12.5' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save cancellation policy' }));
    expect(await screen.findByText('Version 3 applies to new bookings.')).toBeInTheDocument();
    expect(saveCancellationPolicy).toHaveBeenCalledWith('a1', [
      { daysBeforeDeparture: 30, refundPercentage: 100 },
      { daysBeforeDeparture: 14, refundPercentage: 50 },
      { daysBeforeDeparture: 2, refundPercentage: 12.5 },
    ]);
  });

  it('saves the extra-baggage default', async () => {
    vi.mocked(saveAirlineBaggagePolicy).mockResolvedValue({ airlineId: 'a1', configured: true, extraBagPrice: 20000, currency: 'EGP', maxExtraBagsPerPassenger: 1 });
    render(<AirlinePolicies />);
    const form = await screen.findByRole('form', { name: 'Edit extra baggage default' });
    fireEvent.change(within(form).getByLabelText('Price per extra bag'), { target: { value: '20000' } });
    fireEvent.change(within(form).getByLabelText('Maximum extra bags per passenger'), { target: { value: '1' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save extra-baggage default' }));
    expect(await screen.findByText('Extra-baggage default saved')).toBeInTheDocument();
    expect(saveAirlineBaggagePolicy).toHaveBeenCalledWith('a1', { extraBagPrice: 20000, maxExtraBagsPerPassenger: 1 });
  });

  it('shows backend field errors per tier', async () => {
    vi.mocked(saveCancellationPolicy).mockRejectedValue({ statusCode: 400, errors: [{ field: 'tiers.0.refundPercentage', messages: ['refundPercentage must be at most 100'] }] });
    render(<AirlinePolicies />);
    const form = await screen.findByRole('form', { name: 'Edit cancellation tiers' });
    fireEvent.click(within(form).getByRole('button', { name: 'Save cancellation policy' }));
    expect(await within(form).findByText('refundPercentage must be at most 100')).toBeInTheDocument();
  });

  it('explains when no airline is assigned', () => {
    session(null);
    render(<AirlinePolicies />);
    expect(screen.getByRole('heading', { name: 'No airline is assigned to this account' })).toBeInTheDocument();
    expect(getCancellationPolicy).not.toHaveBeenCalled();
  });
});
