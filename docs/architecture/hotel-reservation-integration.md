# Hotel reservation creation (HTL-16, HTL-18)

`POST /api/hotel-bookings` creates one reservation for the authenticated registered user. The user id is the session user. The body cannot name another user or supply a total.

## Request

`hotelId` is the canonical hotel. `checkIn` and `checkOut` use the same date rules as hotel search, including the UTC definition of today. Every room id must belong to that hotel. Each room carries `adults` (a whole number of at least 0) and `children` (ages 0 through 17). The reservation needs at least one adult. Each selected room needs at least one assigned guest. Adults plus children cannot exceed that room's `maxOccupancy`.

## Price and hold

The price is calculated only after the dates, guest counts, and availability checks pass. For each room, `totalStayPrice` is the room's current `pricePerNight` multiplied by `stayNights`. `totalAmount.value` is the sum. Currency is the platform currency. Those amounts are stored on the reservation and are not read from the room again.

The saved status is `Pending Payment`. `holdExpiresAt` is 10 minutes after creation. The rooms are claimed together in one MongoDB transaction. If any room is deactivated, missing a night, blocked, already confirmed, or already held by an unexpired reservation, the transaction rolls back and nothing is saved. The same `HotelReservationGuard` is what hotel search and room blocking call, so a new hold is immediately unavailable to search.

A hold whose `holdExpiresAt` is not in the future no longer claims the room, even before a worker changes its status to `Expired`. This issue does not confirm a reservation and does not take payment.

## Payment coordination

Collection: `hotel_reservations`.

Fields a payment integration can rely on:

- `userId`
- `status` (`Pending Payment` until payment confirmation)
- `totalAmount` as `{ value, currency }` in minor units
- `holdExpiresAt`
- `bookingReference` (same 8-character alphabet as flight bookings, unique in this collection)
- `hotelId`, `checkIn`, `checkOut`, and the snapshotted room prices

Confirmation must require `status: Pending Payment` and `holdExpiresAt` still in the future, then set `status` to `Confirmed` in the same transaction that keeps the room claim. A confirmed stay is represented by `heldStays.holdExpiresAt: null` on the room. This issue does not perform that confirmation. A late payment for an expired hold must not confirm it.

City and country display names are snapshotted from the hotel's seeded `cityId` and `countryCode`. The client cannot send location metadata.
