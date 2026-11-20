/**
 * HTL-03/HTL-04/HTL-06/HTL-15 own room records and full-stay availability.
 * Room management excludes inactive and blocked inventory; reservation overlap checks
 * are added when the hotel booking module provides HOTEL_ROOM_RESERVATION_GUARD.
 */
export const HOTEL_ROOM_AVAILABILITY = Symbol('HOTEL_ROOM_AVAILABILITY');

export interface AvailableHotelRoom {
  id: string;
  name: string;
  type?: string;
  beds?: number;
  maxOccupancy?: number;
  price?: number;
  currency?: string;
}

export interface HotelRoomAvailability {
  roomsForStay(hotelId: string, checkIn: string, checkOut: string): Promise<AvailableHotelRoom[]>;
}
