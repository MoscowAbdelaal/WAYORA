export const HOTEL_ROOM_STATUS_RESERVATIONS = Symbol('HOTEL_ROOM_STATUS_RESERVATIONS');

export interface HotelRoomStatusReservation {
  roomId: string;
  reservationReference: string;
}

/** Booking integration used to overlay active reservations on room status. */
export interface HotelRoomStatusReservations {
  reservationsForRange(hotelId: string, startDate: string, endDate: string): Promise<HotelRoomStatusReservation[]>;
}
