# Hotel reservation creation (HTL-16, HTL-18)

`POST /api/hotel-bookings` creates one reservation for the authenticated registered user. The user id is the session user. The body cannot name another user or supply a total.

## Request

`hotelId` is the canonical hotel. `checkIn` and `checkOut` use the same date rules as hotel search, including the UTC definition of today. Every room id must belong to that hotel. Each room carries `adults` (a whole number of at least 0) and `children` (ages 0 through 17). The reservation needs at least one adult. Each selected room needs at least one assigned guest. Adults plus children cannot exceed that room's `maxOccupancy`.

## Price and hold

The price is calculated only after the dates, guest counts, and availability checks pass. For each room, `totalStayPrice` is the room's current `pricePerNight` multiplied by `stayNights`. `totalAmount.value` is the sum. Currency is the platform currency. Those amounts are stored on the reservation and are not read from the room again.

The saved status is `Pending Payment`. `holdExpiresAt` is 10 minutes after creation. The rooms are claimed together in one MongoDB transaction. If any room is deactivated, missing a night, blocked, already confirmed, or already held by an unexpired reservation, the transaction rolls back and nothing is saved. The same `HotelReservationGuard` is what hotel search and room blocking call, so a new hold is immediately unavailable to search.

A hold whose `holdExpiresAt` is not in the future no longer claims the room. Search uses that rule immediately. `HotelReservationHoldService` then records the lifecycle change: at most 100 due reservations each minute move from `Pending Payment` to `Expired`, and the same transaction removes `heldStays` for that reservation. A second run finds nothing to change. A reservation that payment has already set to `Confirmed` is not expired, and its room claim is not removed. This issue does not confirm a reservation and does not take payment.

## Payment coordination

Collection: `hotel_reservations`.

Fields a payment integration can rely on:

- `userId`
- `status` (`Pending Payment` until payment confirmation)
- `totalAmount` as `{ value, currency }` in minor units
- `holdExpiresAt`
- `bookingReference` (same 8-character alphabet as flight bookings, unique in this collection)
- `hotelId`, `checkIn`, `checkOut`, and the snapshotted room prices

Confirmation is `HotelReservationConfirmationService.confirmVerifiedPayment`. PAY-01 calls it after verifying the payment and passes `outcome: succeeded`, `failed`, or `unverified`. The transition requires `Pending Payment`, `holdExpiresAt` still in the future, and a PAY-02 acceptance. It sets `Confirmed` and `heldStays.holdExpiresAt: null` in one transaction. The booking reference from the hold is not replaced. The expiration job uses the opposite deadline, so only one transition can commit. This module does not call Stripe. A late payment for an expired hold must not confirm it. `expiredAt` records when the unpaid hold was released, and `confirmedAt` records a verified confirmation.

City and country display names are snapshotted from the hotel's seeded `cityId` and `countryCode`. The client cannot send location metadata.
