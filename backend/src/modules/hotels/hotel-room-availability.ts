/**
 * HTL-03/HTL-04/HTL-15 own room records and full-stay availability.
 * HTL-02 calls this only when a later module provides it. Nothing in this module invents rooms.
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
