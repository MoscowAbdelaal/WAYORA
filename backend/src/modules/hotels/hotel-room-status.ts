export const HOTEL_ROOM_STATUS_RESERVATIONS = Symbol('HOTEL_ROOM_STATUS_RESERVATIONS');

export interface HotelRoomStatusReservation {
  roomId: string;
  reservationReference: string;
}

/** Optional booking integration used to overlay confirmed reservations on room status. */
export interface HotelRoomStatusReservations {
  reservationsForRange(hotelId: string, startDate: string, endDate: string): Promise<HotelRoomStatusReservation[]>;
}
