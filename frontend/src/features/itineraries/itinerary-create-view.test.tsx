import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ItineraryCreateView } from './itinerary-create-view';

const mocks = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), create: vi.fn(), airports: vi.fn(), auth: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push, replace: mocks.replace }), usePathname: () => '/itineraries/new' }));
vi.mock('../../components/auth/auth-provider', () => ({ useAuth: () => mocks.auth() }));
vi.mock('../../lib/api/itineraries', () => ({ createItinerary: (...args: unknown[]) => mocks.create(...args) }));
vi.mock('../../lib/api/flights', () => ({ listAirports: () => mocks.airports() }));

const airportList = [{ country_code: 'EG', city_id: 'cairo', city: { city_id: 'cairo', name: 'Cairo' }, country: { code: 'EG', name: 'Egypt' } }];

describe('ItineraryCreateView', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockReturnValue({ user: { id: 'user-id', role: 'Registered User', mustChangePassword: false }, loading: false });
    mocks.airports.mockResolvedValue(airportList);
    mocks.create.mockResolvedValue({ _id: 'trip-id' });
  });

  it('rejects missing fields with inline validation', async () => {
    render(<ItineraryCreateView />);
    await screen.findByLabelText('Egypt');
    fireEvent.click(screen.getByRole('button', { name: 'Create itinerary' }));

    expect(await screen.findByText('Enter an itinerary title.')).toBeInTheDocument();
    expect(screen.getByText('Choose a start date.')).toBeInTheDocument();
    expect(screen.getByText('Choose at least one destination country.')).toBeInTheDocument();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it('submits supported fields and opens the saved itinerary', async () => {
    render(<ItineraryCreateView />);
    await screen.findByLabelText('Egypt');
    fireEvent.change(screen.getByLabelText('Trip title'), { target: { value: 'Cairo weekend' } });
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2027-03-01' } });
    fireEvent.click(screen.getByLabelText('Egypt'));
    fireEvent.click(screen.getByRole('button', { name: 'Create itinerary' }));

    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith({ title: 'Cairo weekend', startDate: '2027-03-01', countries: ['EG'] }));
    expect(mocks.push).toHaveBeenCalledWith('/itineraries/trip-id');
  });

  it('redirects guests to login without sending private data to the URL', async () => {
    mocks.auth.mockReturnValue({ user: null, loading: false });
    render(<ItineraryCreateView />);
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/login?next=%2Fitineraries%2Fnew'));
    expect(screen.queryByRole('heading', { name: 'Create an itinerary' })).not.toBeInTheDocument();
  });
});
