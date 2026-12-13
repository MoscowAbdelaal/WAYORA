import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Itinerary } from '../../types/itineraries';
import { ItineraryEditorView } from './itinerary-editor-view';

const mocks = vi.hoisted(() => ({
  getItinerary: vi.fn(),
  getBudgetSummary: vi.fn(),
  getConvertedBudget: vi.fn(),
  updateItinerary: vi.fn(),
  deleteItineraryDay: vi.fn(),
  reorderItineraryDay: vi.fn(),
  listActivityImages: vi.fn(),
  uploadActivityImages: vi.fn(),
  removeActivityImage: vi.fn(),
  updateBudgetEntry: vi.fn(),
  addBudgetEntry: vi.fn(),
  deleteBudgetEntry: vi.fn(),
  updateTransportCost: vi.fn(),
  addTransportCost: vi.fn(),
  deleteTransportCost: vi.fn(),
  addActivity: vi.fn(),
  searchItineraryHotels: vi.fn(),
  getReferenceCatalog: vi.fn(),
  listFlightBookings: vi.fn(),
  listHotelReservations: vi.fn(),
  listItineraryBookingLinks: vi.fn(),
  addItineraryBookingLink: vi.fn(),
  removeItineraryBookingLink: vi.fn(),
  downloadItineraryPdf: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock('./itinerary-access', () => ({ ItineraryAccess: ({ children }: { children: ReactNode }) => children }));
vi.mock('../../lib/api/reference-data', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/api/reference-data')>(),
  getReferenceCatalog: mocks.getReferenceCatalog,
}));
vi.mock('../../lib/api/flight-bookings', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/api/flight-bookings')>(),
  listFlightBookings: mocks.listFlightBookings,
}));
vi.mock('../../lib/api/hotel-reservations', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/api/hotel-reservations')>(),
  listHotelReservations: mocks.listHotelReservations,
}));
vi.mock('../../lib/api/itineraries', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/api/itineraries')>(),
  deleteItineraryDay: mocks.deleteItineraryDay,
  reorderItineraryDay: mocks.reorderItineraryDay,
  listActivityImages: mocks.listActivityImages,
  uploadActivityImages: mocks.uploadActivityImages,
  removeActivityImage: mocks.removeActivityImage,
  getItinerary: mocks.getItinerary,
  getBudgetSummary: mocks.getBudgetSummary,
  getConvertedBudget: mocks.getConvertedBudget,
  downloadItineraryPdf: mocks.downloadItineraryPdf,
  updateItinerary: mocks.updateItinerary,
  addActivity: mocks.addActivity,
  updateBudgetEntry: mocks.updateBudgetEntry,
  addBudgetEntry: mocks.addBudgetEntry,
  deleteBudgetEntry: mocks.deleteBudgetEntry,
  updateTransportCost: mocks.updateTransportCost,
  addTransportCost: mocks.addTransportCost,
  deleteTransportCost: mocks.deleteTransportCost,
  searchItineraryHotels: mocks.searchItineraryHotels,
  listItineraryBookingLinks: mocks.listItineraryBookingLinks,
  addItineraryBookingLink: mocks.addItineraryBookingLink,
  removeItineraryBookingLink: mocks.removeItineraryBookingLink,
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
  cityGroups: [{ cityId: 'cairo', city: { city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, dayIds: ['day-1'], startDayNumber: 1, endDayNumber: 1, numberOfDays: 1, startDate: '2026-12-20', endDate: '2026-12-20' }],
};

describe('itinerary budget editing', () => {
  afterEach(() => vi.restoreAllMocks());

  beforeEach(() => {
    Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value: function (this: HTMLDialogElement) { this.setAttribute('open', ''); } });
    Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value: function (this: HTMLDialogElement) { this.removeAttribute('open'); } });
    vi.resetAllMocks();
    mocks.getItinerary.mockResolvedValue(itinerary);
    mocks.updateItinerary.mockResolvedValue(itinerary);
    mocks.getBudgetSummary.mockResolvedValue({ status: 'complete', byCurrency: [], unresolvedCosts: [], days: [] });
    mocks.getConvertedBudget.mockReset();
    mocks.deleteItineraryDay.mockResolvedValue({ deleted: true });
    mocks.reorderItineraryDay.mockResolvedValue(itinerary);
    mocks.listActivityImages.mockResolvedValue({ images: [] });
    mocks.uploadActivityImages.mockResolvedValue({ images: [] });
    mocks.removeActivityImage.mockResolvedValue({ message: 'Image removed successfully' });
    mocks.addTransportCost.mockResolvedValue({ _id: 'transport-new' });
    mocks.deleteTransportCost.mockResolvedValue({ deleted: true });
    mocks.getReferenceCatalog.mockResolvedValue({
      countries: [{ code: 'EG', name: 'Egypt', currency: 'EGP' }, { code: 'AE', name: 'United Arab Emirates', currency: 'AED' }],
      cities: [{ city_id: 'cairo', name: 'Cairo', country_code: 'EG' }, { city_id: 'dubai', name: 'Dubai', country_code: 'AE' }],
      attractions: [],
    });
    mocks.updateBudgetEntry.mockResolvedValue({ ...budgetEntry, amount: 30 });
    mocks.addBudgetEntry.mockResolvedValue({ ...budgetEntry, _id: 'budget-new' });
    mocks.deleteBudgetEntry.mockResolvedValue({ deleted: true });
    mocks.addActivity.mockResolvedValue({ _id: 'activity-new', name: 'Visit the museum' });
    mocks.searchItineraryHotels.mockReset();
    mocks.listFlightBookings.mockResolvedValue({ upcoming: [], past: [], cancelled: [] });
    mocks.listHotelReservations.mockResolvedValue({ upcoming: [], past: [], cancelled: [] });
    mocks.listItineraryBookingLinks.mockResolvedValue({ items: [] });
    mocks.addItineraryBookingLink.mockResolvedValue({ _id: 'link-flight-1', dayId: 'day-1', bookingType: 'flight', bookingId: 'flight-1' });
    mocks.removeItineraryBookingLink.mockResolvedValue({ deleted: true });
    mocks.downloadItineraryPdf.mockResolvedValue(new Blob(['%PDF-1.7'], { type: 'application/pdf' }));
  });

  it('downloads the current saved itinerary PDF through the authenticated API helper', async () => {
    const originalCreate = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    const createObjectUrl = vi.fn(() => 'blob:itinerary-pdf');
    const revokeObjectUrl = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createObjectUrl });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeObjectUrl });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    try {
      render(<ItineraryEditorView id="trip-1" />);

      fireEvent.click(await screen.findByRole('button', { name: 'Download PDF' }));

      await waitFor(() => expect(mocks.downloadItineraryPdf).toHaveBeenCalledWith('trip-1'));
      expect(createObjectUrl).toHaveBeenCalledWith(expect.any(Blob));
      expect(click).toHaveBeenCalledOnce();
      expect(revokeObjectUrl).toHaveBeenCalledWith('blob:itinerary-pdf');
    } finally {
      if (originalCreate) Object.defineProperty(URL, 'createObjectURL', originalCreate);
      else Reflect.deleteProperty(URL, 'createObjectURL');
      if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
      else Reflect.deleteProperty(URL, 'revokeObjectURL');
    }
  });

  it('links an eligible owned flight booking to a day and refreshes the budget data', async () => {
    mocks.listFlightBookings.mockResolvedValue({
      upcoming: [{ id: 'flight-1', bookingReference: 'WAY-FLT-1', status: 'Confirmed', segments: [{ direction: 'outbound', flight: { id: 'f1', flightNumber: 'MS777', airline: { name: 'EgyptAir', code: 'MS' }, departureAirport: 'CAI', arrivalAirport: 'LHR', departureTime: '2026-12-20T08:00:00.000Z', arrivalTime: '2026-12-20T12:00:00.000Z' }, cabin: { id: 'c1', type: 'Economy' } }], tripType: 'one-way', passengers: [], totalAmount: { value: 500, currency: 'EGP' }, createdAt: '2026-12-01T00:00:00.000Z', holdExpiresAt: null }],
      past: [], cancelled: [{ id: 'flight-2', bookingReference: 'WAY-FLT-2', status: 'Cancelled', segments: [], tripType: 'one-way', passengers: [], totalAmount: { value: 300, currency: 'EGP' }, createdAt: '2026-12-01T00:00:00.000Z', holdExpiresAt: null }],
    });
    mocks.listItineraryBookingLinks.mockResolvedValueOnce({ items: [] }).mockResolvedValue({ items: [{ _id: 'link-flight-1', dayId: 'day-1', bookingType: 'flight', bookingId: 'flight-1' }] });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.focus(await screen.findByRole('combobox', { name: 'Confirmed flight booking' }));
    fireEvent.click(await screen.findByRole('option', { name: /WAY-FLT-1 · MS777 CAI–LHR/ }));
    expect(screen.queryByRole('option', { name: /WAY-FLT-2/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Link booking' }));

    await waitFor(() => expect(mocks.addItineraryBookingLink).toHaveBeenCalledWith('trip-1', {
      dayId: 'day-1', bookingType: 'flight', bookingId: 'flight-1',
    }));
    expect(mocks.getBudgetSummary).toHaveBeenCalledTimes(2);
    expect(await screen.findByText(/WAY-FLT-1 · MS777 CAI–LHR/)).toBeInTheDocument();
    expect(await screen.findByText('Booking linked to Day 1.')).toBeInTheDocument();
  });

  it('shows and unlinks an existing hotel booking without changing the booking itself', async () => {
    mocks.listItineraryBookingLinks.mockResolvedValueOnce({ items: [{ _id: 'link-hotel-1', dayId: 'day-1', bookingType: 'hotel', bookingId: 'hotel-1' }] }).mockResolvedValue({ items: [] });
    mocks.listHotelReservations.mockResolvedValue({ upcoming: [{ id: 'hotel-1', bookingReference: 'WAY-HTL-1', hotelId: 'hotel-id', hotelName: 'Nile View', city: { name: 'Cairo' }, country: { name: 'Egypt' }, status: 'Confirmed', checkIn: '2026-12-20', checkOut: '2026-12-22', nights: 2, rooms: [], totalAmount: { value: 800, currency: 'EGP' }, holdExpiresAt: '2026-12-19T00:00:00.000Z' }], past: [], cancelled: [] });
    render(<ItineraryEditorView id="trip-1" />);

    expect(await screen.findByText(/WAY-HTL-1 · Nile View/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Unlink' }));

    await waitFor(() => expect(mocks.removeItineraryBookingLink).toHaveBeenCalledWith('trip-1', 'link-hotel-1'));
    expect(mocks.getBudgetSummary).toHaveBeenCalledTimes(2);
    expect(await screen.findByText('No bookings linked to this day.')).toBeInTheDocument();
    expect(await screen.findByText('Booking unlinked.')).toBeInTheDocument();
  });

  it('does not delete a day when the user cancels the confirmation', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Delete day' }));
    expect(await screen.findByRole('dialog', { name: 'Delete Day 1?' })).toBeInTheDocument();
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(mocks.deleteItineraryDay).not.toHaveBeenCalled();
  });

  it('shows a centered WAYORA confirmation before deleting the itinerary', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Delete itinerary' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete this itinerary?' });
    expect(dialog).toHaveClass('fixed', 'inset-0', 'm-auto');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  });

  it('deletes a day only after confirmation', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Delete day' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete day' }));

    await waitFor(() => expect(mocks.deleteItineraryDay).toHaveBeenCalledWith('trip-1', 'day-1'));
    expect(await screen.findByText('Day deleted.')).toBeInTheDocument();
  });

  it('moves a day to an adjacent position and refreshes the itinerary', async () => {
    mocks.getItinerary.mockResolvedValue({
      ...itinerary,
      numberOfDays: 2,
      days: [
        ...itinerary.days,
        { ...itinerary.days[0], _id: 'day-2', dayNumber: 2, date: '2026-12-21' },
      ],
    });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Move day 1 down' }));

    await waitFor(() => expect(mocks.reorderItineraryDay).toHaveBeenCalledWith('trip-1', 'day-1', 2));
    expect(await screen.findByText('Day order updated.')).toBeInTheDocument();
  });

  it('publishes an itinerary through the owner visibility control', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Public' }));

    await waitFor(() => expect(mocks.updateItinerary).toHaveBeenCalledWith('trip-1', { visibility: 'Public' }));
    expect(await screen.findByText('Itinerary is now public.')).toBeInTheDocument();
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

  it('adds a day budget entry in the selected source currency', async () => {
    render(<ItineraryEditorView id="trip-1" />);
    fireEvent.change(await screen.findByLabelText('Amount'), { target: { value: '12.5' } });
    fireEvent.focus(document.getElementById('budget-currency-day-1')!);
    fireEvent.click(screen.getByRole('option', { name: 'EGP' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add budget item' }));

    await waitFor(() => expect(mocks.addBudgetEntry).toHaveBeenCalledWith('trip-1', 'day-1', {
      category: 'Food', amount: 12.5, currency: 'EGP',
    }));
    expect(await screen.findByText('Budget item added.')).toBeInTheDocument();
  });

  it('removes a day budget entry after confirmation', async () => {
    mocks.getItinerary.mockResolvedValue({
      ...itinerary,
      days: [{ ...itinerary.days[0], budgetEntries: [budgetEntry] }],
    });
    render(<ItineraryEditorView id="trip-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove item' }));

    await waitFor(() => expect(mocks.deleteBudgetEntry).toHaveBeenCalledWith('budget-1'));
    expect(await screen.findByText('Budget item removed.')).toBeInTheDocument();
  });

  it('shows itinerary totals by category and day, including intercity transport', async () => {
    const totals = {
      currency: 'EGP', categories: { Food: '10.00', Accommodation: '0.00', 'In-city Transport': '2.00', Activities: '3.00' },
      intercityTransport: '5.00', total: '20.00',
    };
    mocks.getBudgetSummary.mockResolvedValue({
      status: 'complete', byCurrency: [totals], unresolvedCosts: [],
      days: [{ dayId: 'day-1', dayNumber: 1, date: '2026-12-20', status: 'complete', byCurrency: [totals], unresolvedCosts: [] }],
    });
    render(<ItineraryEditorView id="trip-1" />);

    const summary = await screen.findByRole('heading', { name: 'Budget summary' });
    const summaryCard = summary.parentElement?.parentElement;
    expect(summaryCard).toHaveTextContent('Food');
    expect(summaryCard).toHaveTextContent('Intercity transport');
    const dailyTotals = screen.getByText('Totals by day').closest('details')!;
    fireEvent.click(screen.getByText('Totals by day'));
    expect(dailyTotals).toHaveAttribute('open');
    expect(dailyTotals).toHaveTextContent('Food');
    expect(dailyTotals).toHaveTextContent('Intercity transport');
    expect(dailyTotals).toHaveTextContent('20.00');
  });

  it('shows server budget validation errors beneath their matching fields', async () => {
    mocks.updateBudgetEntry.mockRejectedValueOnce({
      statusCode: 400,
      message: 'Validation failed',
      errors: [{ field: 'amount', messages: ['Amount must be greater than zero.'] }],
    });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Edit Food budget item 1' }));
    fireEvent.change(document.getElementById('edit-budget-amount-budget-1')!, { target: { value: '42' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save budget item' }));

    const amount = document.getElementById('edit-budget-amount-budget-1')!;
    await screen.findByText('Amount must be greater than zero.');
    expect(amount).toHaveAttribute('aria-invalid', 'true');
    expect(amount).toHaveAttribute('aria-describedby');
  });

  it('shows the required day city error under the city picker', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add day' }));

    const city = screen.getByRole('combobox', { name: 'City' });
    expect(city).toHaveAttribute('aria-invalid', 'true');
    expect(city).toHaveAttribute('aria-describedby', 'new-day-city-error');
    expect(screen.getByText('Choose a city for this day.')).toBeInTheDocument();
  });

  it('shows trip-detail errors inline when required title data is missing', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.change(await screen.findByLabelText('Title'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));

    const title = screen.getByLabelText('Title');
    expect(title).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Enter a trip title.')).toBeInTheDocument();
  });

  it('shows missing activity name validation under the name field', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add activity' }));

    const name = screen.getByLabelText('Name');
    expect(name).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Enter an activity name.')).toBeInTheDocument();
  });

  it('maps server activity validation errors to the matching input', async () => {
    mocks.addActivity.mockRejectedValueOnce({
      statusCode: 400,
      message: 'Validation failed',
      errors: [{ field: 'name', messages: ['Activity name is too long.'] }],
    });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Museum visit' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add activity' }));

    expect(await screen.findByText('Activity name is too long.')).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
  });

  it('creates an activity with its optional description and local time', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: '  Visit the museum  ' } });
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Explore the Egyptian collection.' } });
    fireEvent.change(screen.getByLabelText('Local time (optional)'), { target: { value: '09:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add activity' }));

    await waitFor(() => expect(mocks.addActivity).toHaveBeenCalledWith('trip-1', 'day-1', {
      name: 'Visit the museum',
      description: 'Explore the Egyptian collection.',
      time: '09:30',
    }));
    expect(await screen.findByText('Activity added.')).toBeInTheDocument();
  });

  it('uploads a supported image to an activity', async () => {
    const activity = { _id: 'activity-1', name: 'Museum visit', description: '', time: null, cost: null, activities: [], attractionId: null };
    mocks.getItinerary.mockResolvedValue({ ...itinerary, days: [{ ...itinerary.days[0], activities: [activity] }] });
    const file = new File(['image'], 'museum.png', { type: 'image/png' });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.change(await screen.findByLabelText('Add images'), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: 'Upload' }));

    await waitFor(() => expect(mocks.uploadActivityImages).toHaveBeenCalledWith('activity-1', [file]));
  });

  it('removes an attached activity image', async () => {
    const activity = { _id: 'activity-1', name: 'Museum visit', description: '', time: null, cost: null, activities: [], attractionId: null };
    mocks.getItinerary.mockResolvedValue({ ...itinerary, days: [{ ...itinerary.days[0], activities: [activity] }] });
    mocks.listActivityImages.mockResolvedValue({ images: [{ id: 'image-1', url: '/api/media/files/image.png', size: 5 }] });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Remove image' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove image' }));
    await waitFor(() => expect(mocks.removeActivityImage).toHaveBeenCalledWith('activity-1', 'image-1'));
  });

  it('keeps an activity image when its removal is cancelled', async () => {
    const activity = { _id: 'activity-1', name: 'Museum visit', description: '', time: null, cost: null, activities: [], attractionId: null };
    mocks.getItinerary.mockResolvedValue({ ...itinerary, days: [{ ...itinerary.days[0], activities: [activity] }] });
    mocks.listActivityImages.mockResolvedValue({ images: [{ id: 'image-1', url: '/api/media/files/image.png', size: 5 }] });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Remove image' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    expect(mocks.removeActivityImage).not.toHaveBeenCalled();
  });

  it('shows transport input validation beside the affected controls', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Add transport' }));

    expect(screen.getByLabelText('Mode')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('combobox', { name: 'From' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('combobox', { name: 'To' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('combobox', { name: 'Budget day' })).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Cost')).toHaveAttribute('aria-invalid', 'true');
    expect(document.getElementById('transport-currency')).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows the preferred-currency total, rate date, and cached-rate notice', async () => {
    mocks.getConvertedBudget.mockResolvedValue({
      status: 'complete', byCurrency: [], unresolvedCosts: [], days: [],
      conversion: {
        targetCurrency: 'USD', categories: { Food: '5.00' }, intercityTransport: '0.00', total: '5.00',
        status: 'complete', days: [{ dayId: 'day-1', dayNumber: 1, date: '2026-12-20', total: '5.00', categories: { Food: '5.00' }, intercityTransport: '0.00' }],
        appliedRates: [{ sourceCurrency: 'EGP', targetCurrency: 'USD', numerator: '1', denominator: '10', rateDate: '2026-12-11', kind: 'provider' }],
        rateDate: '2026-12-11', snapshotId: 'fx-1', provider: 'test-provider', baseCurrency: 'USD',
        fetchedAt: '2026-12-11T12:00:00.000Z', providerDate: '2026-12-11', cached: true, stale: true,
        fallbackReason: 'provider-unavailable', rounding: 'half-up',
      },
    });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Convert to my preferred currency' }));

    expect(await screen.findByRole('heading', { name: 'Converted total · USD' })).toBeInTheDocument();
    expect(screen.getByText('5.00 USD')).toBeInTheDocument();
    expect(screen.getByText(/Rate date: 2026-12-11/)).toHaveTextContent('Cached rate data is being used.');
    expect(screen.getByText('EGP → USD: 1/10 · 2026-12-11')).toBeInTheDocument();
    expect(mocks.getConvertedBudget).toHaveBeenCalledWith('trip-1');
  });

  it('keeps original budget values and shows a useful message when conversion fails', async () => {
    mocks.getConvertedBudget.mockRejectedValue({ statusCode: 503, message: 'Currency conversion is temporarily unavailable.' });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Convert to my preferred currency' }));

    const conversionError = await screen.findByText(/Currency conversion is temporarily unavailable\./);
    expect(conversionError).toHaveAttribute('role', 'alert');
    expect(conversionError).toHaveTextContent('Original values remain unchanged.');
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

  it('adds an intercity transport cost with canonical cities, day, amount, and currency', async () => {
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.change(await screen.findByLabelText('Mode'), { target: { value: 'Train' } });
    fireEvent.change(screen.getByLabelText('Cost'), { target: { value: '18.5' } });
    fireEvent.focus(document.getElementById('transport-from')!);
    fireEvent.click(screen.getByRole('option', { name: /Cairo/ }));
    fireEvent.focus(document.getElementById('transport-to')!);
    fireEvent.click(screen.getByRole('option', { name: /Dubai/ }));
    fireEvent.focus(document.getElementById('transport-day')!);
    fireEvent.click(screen.getByRole('option', { name: /Day 1 · Cairo/ }));
    fireEvent.focus(document.getElementById('transport-currency')!);
    fireEvent.click(screen.getByRole('option', { name: 'EGP' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add transport' }));

    await waitFor(() => expect(mocks.addTransportCost).toHaveBeenCalledWith('trip-1', {
      mode: 'Train', fromCityId: 'cairo', toCityId: 'dubai', amount: 18.5, currency: 'EGP', dayId: 'day-1',
    }));
    expect(await screen.findByText('Transport cost added.')).toBeInTheDocument();
  });

  it('removes an intercity transport cost after confirmation', async () => {
    mocks.getItinerary.mockResolvedValue({
      ...itinerary,
      transportCosts: [{ _id: 'transport-1', mode: 'Train', fromCityId: 'cairo', toCityId: 'dubai', amount: 18.5, currency: 'EGP', dayId: 'day-1' }],
    });
    render(<ItineraryEditorView id="trip-1" />);
    const transportCard = (await screen.findByRole('heading', { name: 'Intercity transport' })).parentElement?.parentElement;
    fireEvent.click(within(transportCard!).getByRole('button', { name: 'Remove' }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Remove cost' }));

    await waitFor(() => expect(mocks.deleteTransportCost).toHaveBeenCalledWith('transport-1'));
    expect(await screen.findByText('Transport cost removed.')).toBeInTheDocument();
  });

  it('searches stays for a selected city group and carries derived criteria to hotel details', async () => {
    mocks.searchItineraryHotels.mockResolvedValue({
      items: [{ id: 'hotel-1', name: 'Cairo Inn', address: 'Cairo', city: { city_id: 'cairo', name: 'Cairo' }, country: { code: 'EG', name: 'Egypt' }, description: '', photos: [], starClassification: 4, amenities: [], availableRoomCount: 2 }],
      total: 1, page: 1, limit: 10, totalPages: 1,
      criteria: { city: { city_id: 'cairo', name: 'Cairo' }, checkIn: '2026-12-20', checkOut: '2026-12-21', guests: 2, rooms: 1 },
      filters: { minPrice: null, maxPrice: null, minRating: null, sort: null, order: null },
    });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.change(await screen.findByLabelText('Guests'), { target: { value: '2' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Search available stays' }));

    expect(await screen.findByRole('link', { name: 'View details for Cairo Inn' })).toHaveAttribute(
      'href', '/hotels/hotel-1?cityId=cairo&checkIn=2026-12-20&checkOut=2026-12-21&guests=2&rooms=1',
    );
    expect(mocks.searchItineraryHotels).toHaveBeenCalledWith('trip-1', { groupStartDayId: 'day-1', guests: 2, rooms: 1 });
  });

  it('uses the selected city group first-day ID for hotel searches', async () => {
    mocks.getItinerary.mockResolvedValue({
      ...itinerary,
      cityGroups: [
        ...itinerary.cityGroups,
        { cityId: 'luxor', city: { city_id: 'luxor', name: 'Luxor', country_code: 'EG' }, dayIds: ['day-2'], startDayNumber: 2, endDayNumber: 3, numberOfDays: 2, startDate: '2026-12-21', endDate: '2026-12-22' },
      ],
    });
    mocks.searchItineraryHotels.mockResolvedValue({
      items: [], total: 0, page: 1, limit: 10, totalPages: 0,
      criteria: { city: { city_id: 'luxor', name: 'Luxor' }, checkIn: '2026-12-21', checkOut: '2026-12-23', guests: 1, rooms: 1 },
      filters: { minPrice: null, maxPrice: null, minRating: null, sort: null, order: null },
    });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.focus(await screen.findByRole('combobox', { name: 'City group' }));
    fireEvent.click(await screen.findByRole('option', { name: /Luxor · Days 2–3/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Search available stays' }));

    await screen.findByRole('heading', { name: 'No available stays in this group' });
    expect(mocks.searchItineraryHotels).toHaveBeenCalledWith('trip-1', { groupStartDayId: 'day-2', guests: 1, rooms: 1 });
  });

  it('shows hotel search failures and retries availability in place', async () => {
    mocks.searchItineraryHotels.mockRejectedValueOnce({ statusCode: 503, message: 'Hotel availability is unavailable.' });
    mocks.searchItineraryHotels.mockResolvedValueOnce({ items: [], total: 0, page: 1, limit: 10, totalPages: 0,
      criteria: { city: { city_id: 'cairo', name: 'Cairo' }, checkIn: '2026-12-20', checkOut: '2026-12-21', guests: 1, rooms: 1 },
      filters: { minPrice: null, maxPrice: null, minRating: null, sort: null, order: null } });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Search available stays' }));
    expect(await screen.findByText('Hotel availability is unavailable.')).toBeInTheDocument();
    const hotelAlert = screen.getAllByRole('alert').find((alert) => alert.textContent?.includes('Hotel availability is unavailable.'));
    expect(hotelAlert).toBeDefined();
    fireEvent.click(within(hotelAlert!).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No available stays in this group')).toBeInTheDocument();
    expect(mocks.searchItineraryHotels).toHaveBeenCalledTimes(2);
  });

  it('associates structured stay-search validation errors with their controls', async () => {
    mocks.searchItineraryHotels.mockRejectedValueOnce({
      statusCode: 400,
      message: 'Validation failed',
      errors: [
        { field: 'guests', messages: ['Guests must be between 1 and 20.'] },
        { field: 'rooms', messages: ['Rooms must be between 1 and 10.'] },
      ],
    });
    render(<ItineraryEditorView id="trip-1" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Search available stays' }));

    const guests = await screen.findByLabelText('Guests');
    const rooms = screen.getByLabelText('Rooms');
    expect(guests).toHaveAttribute('aria-invalid', 'true');
    expect(rooms).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByText('Guests must be between 1 and 20.')).toBeInTheDocument();
    expect(screen.getByText('Rooms must be between 1 and 10.')).toBeInTheDocument();
    expect(screen.queryByText('Validation failed')).not.toBeInTheDocument();
  });
});
