import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ItineraryCityGroups } from './itinerary-city-groups';

describe('ItineraryCityGroups', () => {
  it('shows consecutive visit length, dates, and independent currency subtotals', () => {
    render(<ItineraryCityGroups groups={[
      {
        cityId: 'cairo',
        city: { city_id: 'cairo', name: 'Cairo', country_code: 'EG' },
        dayIds: ['day-1', 'day-2'],
        startDayNumber: 1,
        endDayNumber: 2,
        numberOfDays: 2,
        startDate: '2026-12-01',
        endDate: '2026-12-02',
        budgetStatus: 'complete',
        budgetSubtotals: [
          { currency: 'EGP', categories: {}, intercityTransport: '0.00', total: '30.00' },
          { currency: 'USD', categories: {}, intercityTransport: '0.00', total: '4.00' },
        ],
      },
      {
        cityId: 'alexandria',
        city: { city_id: 'alexandria', name: 'Alexandria', country_code: 'EG' },
        dayIds: ['day-3'],
        startDayNumber: 3,
        endDayNumber: 3,
        numberOfDays: 1,
        startDate: '2026-12-03',
        endDate: '2026-12-03',
        budgetStatus: 'incomplete',
        budgetSubtotals: [],
      },
    ]} />);

    const section = screen.getByRole('region', { name: 'Itinerary city groups' });
    expect(within(section).getByText('Cairo')).toBeInTheDocument();
    expect(within(section).getByText('2 days · Days 1–2')).toBeInTheDocument();
    expect(within(section).getByText('EGP')).toBeInTheDocument();
    expect(within(section).getByText('30.00')).toBeInTheDocument();
    expect(within(section).getByText('USD')).toBeInTheDocument();
    expect(within(section).getByText('4.00')).toBeInTheDocument();
    expect(within(section).getByText(/some activity costs need a currency/i)).toBeInTheDocument();
    expect(within(section).getByText('No budgeted costs.')).toBeInTheDocument();
  });

  it('does not render a group section when an itinerary has no days', () => {
    const { container } = render(<ItineraryCityGroups groups={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
