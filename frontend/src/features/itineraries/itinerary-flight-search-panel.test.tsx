import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listAirports } from '../../lib/api/flights';
import { searchItineraryFlights } from '../../lib/api/itineraries';
import { airportsFixture, oneWayResponseFixture, roundTripResponseFixture, searchResultFixture } from '../flights/flight-search.fixture';
import type { ItineraryFlightSearchResponse } from '../../types/itineraries';
import { ItineraryFlightSearchPanel } from './itinerary-flight-search-panel';

vi.mock('../../lib/api/flights', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/api/flights')>(),
  listAirports: vi.fn(),
}));
vi.mock('../../lib/api/itineraries', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/api/itineraries')>(),
  searchItineraryFlights: vi.fn(),
}));

const destinationCity = { city_id: 'cairo', name: 'Cairo', country_code: 'EG' };
const baseResponse = (): ItineraryFlightSearchResponse => ({
  itineraryId: 'trip-1', destinationCity, departureAirport: 'LHR', tripType: 'one-way',
  departureDate: '2027-01-05', returnDate: null, destinationAirports: ['CAI'],
  status: 'searched', reason: null,
  results: [{ arrivalAirport: 'CAI', search: oneWayResponseFixture({
    items: [searchResultFixture({ flightId: 'itinerary-flight', departureAirport: 'LHR', arrivalAirport: 'CAI' })],
    total: 11, page: 1, totalPages: 2,
    criteria: { departureAirport: 'LHR', arrivalAirport: 'CAI', departureDate: '2027-01-05', passengers: 1 },
  }) }],
});

describe('ItineraryFlightSearchPanel (ITN-26)', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(listAirports).mockResolvedValue(airportsFixture);
    vi.mocked(searchItineraryFlights).mockResolvedValue(baseResponse());
  });

  async function chooseOrigin() {
    fireEvent.focus(await screen.findByRole('combobox', { name: 'From airport' }));
    fireEvent.click(await screen.findByRole('option', { name: /LHR/ }));
  }

  it('defaults outbound date to itinerary start, searches server-selected city airports and displays flight details', async () => {
    render(<ItineraryFlightSearchPanel itineraryId="trip-1" startDate="2027-01-05" lastDayDate="2027-01-07" destinationCity={destinationCity} />);
    expect(await screen.findByLabelText('Outbound date')).toHaveValue('2027-01-05');
    await chooseOrigin();
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));

    expect(await screen.findByRole('article', { name: /MS777.*LHR to CAI/ })).toBeInTheDocument();
    expect(searchItineraryFlights).toHaveBeenCalledWith('trip-1', {
      tripType: 'one-way', departureAirport: 'LHR', passengers: 1,
      departureDate: '2027-01-05', page: 1,
    });
    expect(screen.getByRole('link', { name: 'Flight details for MS777' })).toHaveAttribute('href', '/flights/itinerary-flight');
  });

  it('defaults a round-trip return date to the final itinerary day and searches both legs', async () => {
    vi.mocked(searchItineraryFlights).mockResolvedValue({
      ...baseResponse(), tripType: 'round-trip', returnDate: '2030-12-07',
      results: [{ arrivalAirport: 'CAI', search: roundTripResponseFixture({
        criteria: { departureAirport: 'LHR', arrivalAirport: 'CAI', departureDate: '2027-01-05', returnDate: '2027-01-07', passengers: 1 },
      }) }],
    });
    render(<ItineraryFlightSearchPanel itineraryId="trip-1" startDate="2027-01-05" lastDayDate="2027-01-07" destinationCity={destinationCity} />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Round trip' }));
    expect(screen.getByLabelText('Return date')).toHaveValue('2027-01-07');
    await chooseOrigin();
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));

    expect(await screen.findByRole('heading', { name: 'Outbound flights · 11 flights' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Return options · 2 flights' })).toBeInTheDocument();
    expect(searchItineraryFlights).toHaveBeenCalledWith('trip-1', {
      tripType: 'round-trip', departureAirport: 'LHR', passengers: 1,
      departureDate: '2027-01-05', returnDate: '2027-01-07', page: 1, returnPage: 1,
    });
  });

  it('uses server pagination for results longer than one page', async () => {
    render(<ItineraryFlightSearchPanel itineraryId="trip-1" startDate="2027-01-05" lastDayDate="2027-01-07" destinationCity={destinationCity} />);
    await chooseOrigin();
    fireEvent.click(screen.getByRole('button', { name: 'Search flights' }));
    await screen.findByRole('article', { name: /MS777.*LHR to CAI/ });
    fireEvent.click(screen.getByRole('button', { name: 'Next outbound page' }));

    await waitFor(() => expect(searchItineraryFlights).toHaveBeenLastCalledWith('trip-1', {
      tripType: 'one-way', departureAirport: 'LHR', passengers: 1,
      departureDate: '2027-01-05', page: 2,
    }));
  });

  it('does not search without a valid origin airport', async () => {
    render(<ItineraryFlightSearchPanel itineraryId="trip-1" startDate="2027-01-05" lastDayDate="2027-01-07" destinationCity={destinationCity} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Search flights' }));
    expect(await screen.findByText('Choose an airport from the list.')).toBeInTheDocument();
    expect(searchItineraryFlights).not.toHaveBeenCalled();
  });
});
