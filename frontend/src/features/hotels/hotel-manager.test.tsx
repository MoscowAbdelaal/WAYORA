import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getManagedHotel, listManagedRooms } from '../../lib/api/hotel-management';
import { hotelDetailsFixture } from './hotel-details.fixture';
import { HotelManager } from './hotel-manager';

vi.mock('../../lib/api/hotel-management', () => ({
  getManagedHotel: vi.fn(),
  listManagedRooms: vi.fn(),
  updateHotelProfile: vi.fn(),
  setHotelTimes: vi.fn(),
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

describe('Hotel manager', () => {
  beforeEach(() => {
    loadHotel.mockReset();
    loadRooms.mockReset();
  });

  it('shows the authorization error and hides room editing when the hotel service rejects the account', async () => {
    loadHotel.mockResolvedValue(hotelDetailsFixture());
    loadRooms.mockRejectedValue({ statusCode: 403, message: 'Hotel moderators can edit only their assigned hotel profile' });
    render(<HotelManager hotelId="hotel-other" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Hotel moderators can edit only their assigned hotel profile');
    expect(screen.queryByRole('button', { name: 'Add room' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/hotel id/i)).not.toBeInTheDocument();
  });
});
