/** GEN-11 reservation lifecycle. Creation only writes Pending Payment. */
export enum HotelReservationStatus {
  PendingPayment = 'Pending Payment',
  Confirmed = 'Confirmed',
  Completed = 'Completed',
  Cancelled = 'Cancelled',
  Expired = 'Expired',
}
