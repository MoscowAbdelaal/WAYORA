# Hotel room holds (HTL-18)

`POST /api/hotel-bookings` is the hold. It creates one `Pending Payment` reservation and claims every selected room in the same MongoDB transaction for 10 minutes. The room update is conditional: a room that is blocked, inactive, or already claimed is not modified. If any selected room fails that update, the transaction rolls back, so a rejected request leaves no reservation and no room claim. An in-process lock orders the room ids; the conditional room update is what serializes concurrent requests.

## Expiration

`HotelReservationHoldService` runs every minute. It loads up to 100 reservations that are still `Pending Payment` and whose `holdExpiresAt` is less than or equal to the current time. For each one, a transaction does both of these steps or neither:

1. Change the reservation to `Expired` and set `expiredAt`, but only while it is still `Pending Payment` and the deadline has passed.
2. Remove that reservation's `heldStays` from each of its rooms.

Running the job again matches no reservation, so it does not release a stay that payment has confirmed. A reservation that fails to expire stays `Pending Payment` and is selected on the next run. Availability checks treat a hold as released as soon as `holdExpiresAt` is no longer in the future, including before this job records `Expired`.

## Payment

`HotelReservationConfirmationService.confirmVerifiedPayment` confirms a reservation only when PAY-01 reports `outcome: succeeded`, the reservation is `Pending Payment`, and `holdExpiresAt` is still in the future. That same transaction sets the matching `heldStays.holdExpiresAt` to null. The expiration job uses the opposite deadline, so only one of those transitions can commit. This module does not call Stripe. A failed or unverified payment does not confirm the reservation.
