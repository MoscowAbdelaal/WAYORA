# Hotel reservation confirmation (HTL-17)

PAY-01 verifies the Stripe webhook and calls `HotelReservationConfirmationService.confirmInTransaction` with the reservation ID, stable local payment ID, booked amount, owner and policy receipt. The same transaction records the verified payment and confirms the room holds. After commit, PAY-01 calls `notifyVerifiedPayment` to send the confirmation. The hotel module's `confirmVerifiedPayment` entry point also reuses the confirmation operation.

A `succeeded` result confirms the reservation only when all of these are true:

- the reservation is `Pending Payment`;
- `holdExpiresAt` is still in the future;
- the owner has a PAY-02 policy acceptance for that reservation.

The confirmation and the room update run in one transaction. The status becomes `Confirmed`, `confirmedAt` is set, and each selected room's hold is kept with `heldStays.holdExpiresAt` set to null. The booking reference created for the hold stays as it is. Every room remains on that same reservation. The returned details are the reservation, its rooms, the dates, the server total, the reference, and `confirmedAt`.

The service then sends one GEN-01 notification with type `booking_confirmation` and category `booking`. The message includes the reference, hotel, dates, room names, and total. A second succeeded callback returns the same reservation and does not send another notification. If sending the notification fails, the reservation stays confirmed and the next callback tries the notification again.

A `failed` or `unverified` outcome, a missing policy acceptance, and a hold whose deadline has passed leave the reservation unchanged. A payment that succeeds after expiry must be refunded by PAY-01. This issue does not generate a PDF.
