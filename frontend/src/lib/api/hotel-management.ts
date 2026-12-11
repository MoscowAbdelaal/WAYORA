import { apiClient } from './client';
import type {
  HotelDetails,
  ManagedHotelRoom,
  RoomAvailabilityPlan,
  RoomDateStatus,
} from '../../types/hotels';

function hotelPath(hotelId: string): string {
  return `/hotels/${encodeURIComponent(hotelId)}`;
}

function roomPath(hotelId: string, roomId: string): string {
  return `${hotelPath(hotelId)}/rooms/${encodeURIComponent(roomId)}`;
}

export function getManagedHotel(hotelId: string): Promise<HotelDetails> {
  return apiClient.get<HotelDetails>(hotelPath(hotelId), undefined, { cache: 'no-store' });
}

export function updateHotelProfile(hotelId: string, body: FormData): Promise<HotelDetails> {
  return apiClient.sendForm<HotelDetails>(hotelPath(hotelId), 'PATCH', body);
}

export function setHotelTimes(
  hotelId: string,
  times: { checkInTime: string; checkOutTime: string },
): Promise<{ checkInTime: string | null; checkOutTime: string | null }> {
  return apiClient.put(hotelPath(hotelId) + '/policies', times);
}

export function setHotelCancellationTiers(
  hotelId: string,
  tiers: Array<{ daysBeforeCheckIn: number; refundPercentage: number }>,
): Promise<Pick<HotelDetails, 'checkInTime' | 'checkOutTime' | 'cancellationPolicy'>> {
  return apiClient.put(hotelPath(hotelId) + '/policies', { tiers });
}

export function listManagedRooms(hotelId: string): Promise<ManagedHotelRoom[]> {
  return apiClient.get<ManagedHotelRoom[]>(`${hotelPath(hotelId)}/rooms`, undefined, { cache: 'no-store' });
}

export function createManagedRoom(
  hotelId: string,
  room: { name: string; type: string; beds: number; maxOccupancy: number; pricePerNight: number },
): Promise<ManagedHotelRoom> {
  return apiClient.post(`${hotelPath(hotelId)}/rooms`, room);
}

export function updateManagedRoom(
  hotelId: string,
  roomId: string,
  changes: { beds?: number; maxOccupancy?: number; pricePerNight?: number },
): Promise<ManagedHotelRoom> {
  return apiClient.patch(roomPath(hotelId, roomId), changes);
}

export function addRoomPeriod(
  hotelId: string,
  roomId: string,
  period: { startDate: string; endDate: string },
): Promise<RoomAvailabilityPlan> {
  return apiClient.post(`${roomPath(hotelId, roomId)}/availability`, period);
}

export function getRoomPlan(hotelId: string, roomId: string): Promise<RoomAvailabilityPlan> {
  return apiClient.get(`${roomPath(hotelId, roomId)}/availability`, undefined, { cache: 'no-store' });
}

export function blockRoomDates(
  hotelId: string,
  roomId: string,
  period: { startDate: string; endDate: string },
): Promise<RoomAvailabilityPlan> {
  return apiClient.post(`${roomPath(hotelId, roomId)}/blocks`, period);
}

export function deactivateManagedRoom(hotelId: string, roomId: string): Promise<ManagedHotelRoom> {
  return apiClient.patch(`${roomPath(hotelId, roomId)}/deactivate`);
}

export function deleteManagedRoom(hotelId: string, roomId: string): Promise<void> {
  return apiClient.delete(roomPath(hotelId, roomId));
}

export function getRoomDateStatus(
  hotelId: string,
  range: { startDate: string; endDate: string },
): Promise<{ rooms: RoomDateStatus[] }> {
  return apiClient.get(`${hotelPath(hotelId)}/availability`, range, { cache: 'no-store' });
}
