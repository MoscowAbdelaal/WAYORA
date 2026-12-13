import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteManagedRoom, getManagedHotel, getRoomDateStatus, listManagedRooms, setHotelCancellationTiers, setHotelTimes } from '../../lib/api/hotel-management';
import { hotelDetailsFixture } from './hotel-details.fixture';
import { HotelManager } from './hotel-manager';

vi.mock('../../lib/api/hotel-management', () => ({
  getManagedHotel: vi.fn(),
  listManagedRooms: vi.fn(),
  updateHotelProfile: vi.fn(),
  setHotelTimes: vi.fn(),
  setHotelCancellationTiers: vi.fn(),
  createManagedRoom: vi.fn(),
  updateManagedRoom: vi.fn(),
  addRoomPeriod: vi.fn(),
  getRoomPlan: vi.fn(),
  blockRoomDates: vi.fn(),
  deactivateManagedRoom: vi.fn(),
  deleteManagedRoom: vi.fn(),
  getRoomDateStatus: vi.fn(),
}));

const loadHotel = vi.mocked(getManagedHotel);
const loadRooms = vi.mocked(listManagedRooms);
const saveTiers = vi.mocked(setHotelCancellationTiers);

describe('Hotel manager', () => {
  beforeEach(() => {
    loadHotel.mockReset();
    loadRooms.mockReset();
    saveTiers.mockReset();
  });

  it('shows the authorization error and hides room editing when the hotel service rejects the account', async () => {
    loadHotel.mockResolvedValue(hotelDetailsFixture());
    loadRooms.mockRejectedValue({ statusCode: 403, message: 'Hotel moderators can edit only their assigned hotel profile' });
    render(<HotelManager hotelId="hotel-other" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Hotel moderators can edit only their assigned hotel profile');
    expect(screen.queryByRole('button', { name: 'Add room' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/hotel id/i)).not.toBeInTheDocument();
  });

  it('lets the hotel moderator add and save cancellation refund tiers', async () => {
    loadHotel.mockResolvedValue(hotelDetailsFixture({ cancellationPolicy: { configured: false, tiers: [] } }));
    loadRooms.mockResolvedValue([]);
    saveTiers.mockResolvedValue({
      checkInTime: '15:00',
      checkOutTime: '11:00',
      cancellationPolicy: { configured: true, tiers: [{ daysBeforeCheckIn: 7, refundPercentage: 50 }] },
    });

    render(<HotelManager hotelId="assigned-hotel" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add refund tier' }));
    fireEvent.change(screen.getByLabelText('Days before check-in'), { target: { value: '7' } });
    fireEvent.change(screen.getByLabelText('Refund percentage'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save cancellation policy' }));

    expect(await screen.findByText('Cancellation policy saved.')).toBeInTheDocument();
    expect(saveTiers).toHaveBeenCalledWith('assigned-hotel', [{ daysBeforeCheckIn: 7, refundPercentage: 50 }]);
  });

  it('paginates hotel room management when the inventory exceeds ten rooms', async () => {
    loadHotel.mockResolvedValue(hotelDetailsFixture());
    loadRooms.mockResolvedValue(Array.from({ length: 11 }, (_, index) => ({
      id: `room-${index + 1}`, hotelId: 'assigned-hotel', name: `Room ${index + 1}`, type: 'Suite',
      beds: 2, maxOccupancy: 3, pricePerNight: 10000, currency: 'EGP', status: 'Active',
    })));

    render(<HotelManager hotelId="assigned-hotel" />);

    expect(await screen.findByText('Room 1')).toBeInTheDocument();
    expect(screen.queryByText('Room 11')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Room 11')).toBeInTheDocument();
    expect(screen.queryByText('Room 1')).not.toBeInTheDocument();
  });

  it('uses a WAYORA confirmation dialog before deleting a room', async () => {
    loadHotel.mockResolvedValue(hotelDetailsFixture());
    loadRooms.mockResolvedValue([{
      id: 'room-1', hotelId: 'assigned-hotel', name: 'River suite', type: 'Suite',
      beds: 2, maxOccupancy: 3, pricePerNight: 10000, currency: 'EGP', status: 'Active',
    }]);

    render(<HotelManager hotelId="assigned-hotel" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Delete$/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Delete River suite?' });
    expect(dialog).toHaveClass('fixed', 'inset-0', 'm-auto');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(vi.mocked(deleteManagedRoom)).not.toHaveBeenCalled();
  });

  it('paginates room status results when the range returns more than ten rooms', async () => {
    loadHotel.mockResolvedValue(hotelDetailsFixture());
    loadRooms.mockResolvedValue([]);
    vi.mocked(getRoomDateStatus).mockResolvedValue({ rooms: Array.from({ length: 11 }, (_, index) => ({ roomId: `room-${index + 1}`, roomName: `Room ${index + 1}`, status: 'Available' })) });

    render(<HotelManager hotelId="assigned-hotel" />);
    fireEvent.change(await screen.findByLabelText('Start'), { target: { value: '2027-01-01' } });
    fireEvent.change(screen.getByLabelText('End'), { target: { value: '2027-01-03' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show status' }));

    expect(await screen.findByText('Room 1')).toBeInTheDocument();
    expect(screen.queryByText('Room 11')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Room 11')).toBeInTheDocument();
  });

  it('associates backend check-in validation with the matching time field', async () => {
    loadHotel.mockResolvedValue(hotelDetailsFixture());
    loadRooms.mockResolvedValue([]);
    vi.mocked(setHotelTimes).mockRejectedValueOnce({
      statusCode: 400,
      message: 'Validation failed',
      errors: [{ field: 'checkInTime', messages: ['Use a valid local time.'] }],
    });
    render(<HotelManager hotelId="assigned-hotel" />);
    const checkIn = await screen.findByLabelText('Check-in time');
    fireEvent.change(checkIn, { target: { value: '15:00' } });
    fireEvent.change(screen.getByLabelText('Check-out time'), { target: { value: '11:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save times' }));

    expect(await screen.findByText('Use a valid local time.')).toBeInTheDocument();
    expect(checkIn).toHaveAttribute('aria-invalid', 'true');
  });

  it('rejects duplicate days-before-check-in thresholds before saving', async () => {
    loadHotel.mockResolvedValue(hotelDetailsFixture({ cancellationPolicy: { configured: true, tiers: [] } }));
    loadRooms.mockResolvedValue([]);

    render(<HotelManager hotelId="assigned-hotel" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add refund tier' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add refund tier' }));
    const dayFields = screen.getAllByLabelText('Days before check-in');
    const refundFields = screen.getAllByLabelText('Refund percentage');
    fireEvent.change(dayFields[0], { target: { value: '7' } });
    fireEvent.change(dayFields[1], { target: { value: '7' } });
    fireEvent.change(refundFields[0], { target: { value: '50' } });
    fireEvent.change(refundFields[1], { target: { value: '25' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save cancellation policy' }));

    expect(await screen.findByText('Each days-before-check-in threshold must be unique.')).toBeInTheDocument();
    expect(saveTiers).not.toHaveBeenCalled();
  });
});
