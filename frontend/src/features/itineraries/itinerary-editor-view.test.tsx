import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Itinerary } from '../../types/itineraries';
import { ItineraryEditorView } from './itinerary-editor-view';

const mocks = vi.hoisted(() => ({
  getItinerary: vi.fn(),
  getBudgetSummary: vi.fn(),
  updateBudgetEntry: vi.fn(),
  updateTransportCost: vi.fn(),
  getReferenceCatalog: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('./itinerary-access', () => ({ ItineraryAccess: ({ children }: { children: ReactNode }) => children }));
vi.mock('../../lib/api/reference-data', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/api/reference-data')>(),
  getReferenceCatalog: mocks.getReferenceCatalog,
}));
vi.mock('../../lib/api/itineraries', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/api/itineraries')>(),
  getItinerary: mocks.getItinerary,
  getBudgetSummary: mocks.getBudgetSummary,
  updateBudgetEntry: mocks.updateBudgetEntry,
  updateTransportCost: mocks.updateTransportCost,
}));

const budgetEntry = { _id: 'budget-1', category: 'Food', amount: 25, currency: 'EGP' };
const itinerary: Itinerary = {
  _id: 'trip-1', title: 'Cairo break', countries: [{ code: 'EG', name: 'Egypt' }],
  cities: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }], cityIds: ['cairo'],
  startDate: '2026-12-20T00:00:00.000Z', numberOfDays: 1, visibility: 'Private',
  days: [{
    _id: 'day-1', cityId: 'cairo', notes: '', dayNumber: 1, date: '2026-12-20',
    city: { city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, activities: [], budgetEntries: [budgetEntry],
  }],
  transportCosts: [], createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
};

describe('itinerary budget editing', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.getItinerary.mockResolvedValue(itinerary);
    mocks.getBudgetSummary.mockResolvedValue({ status: 'complete', byCurrency: [], unresolvedCosts: [], days: [] });
    mocks.getReferenceCatalog.mockResolvedValue({
      countries: [{ code: 'EG', name: 'Egypt', currency: 'EGP' }],
      cities: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }],
      attractions: [],
    });
    mocks.updateBudgetEntry.mockResolvedValue({ ...budgetEntry, amount: 30 });
  });

  it('edits an existing day budget entry and refreshes the itinerary', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit Food budget item 1' }));
    fireEvent.change(screen.getAllByLabelText('Amount')[0], { target: { value: '30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save budget item' }));

    await waitFor(() => expect(mocks.updateBudgetEntry).toHaveBeenCalledWith('budget-1', {
      category: 'Food', amount: 30, currency: 'EGP',
    }));
    expect(await screen.findByText('Budget item updated.')).toBeInTheDocument();
    expect(mocks.getItinerary).toHaveBeenCalledTimes(2);
  });

  it('edits an existing intercity transport cost and refreshes the itinerary', async () => {
    const withTransport: Itinerary = {
      ...itinerary,
      transportCosts: [{
        _id: 'transport-1', mode: 'Train', fromCityId: 'cairo', toCityId: 'cairo',
        amount: 100, currency: 'EGP', dayId: 'day-1',
      }],
    };
    mocks.getItinerary.mockResolvedValue(withTransport);
    mocks.updateTransportCost.mockResolvedValue({ ...withTransport.transportCosts[0], mode: 'Ferry', amount: 120 });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit transport cost 1' }));
    fireEvent.change(screen.getAllByLabelText('Mode')[0], { target: { value: 'Ferry' } });
    fireEvent.change(screen.getAllByLabelText('Cost')[0], { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save transport cost' }));

    await waitFor(() => expect(mocks.updateTransportCost).toHaveBeenCalledWith('transport-1', {
      mode: 'Ferry', fromCityId: 'cairo', toCityId: 'cairo', dayId: 'day-1', amount: 120, currency: 'EGP',
    }));
    expect(await screen.findByText('Transport cost updated.')).toBeInTheDocument();
    expect(mocks.getItinerary).toHaveBeenCalledTimes(2);
  });
});
