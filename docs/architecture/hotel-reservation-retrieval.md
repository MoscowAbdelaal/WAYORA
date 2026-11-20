# Hotel reservation retrieval (HTL-20)

`GET /api/hotel-bookings` lists the reservations owned by the authenticated registered user. The user id comes from the session. A query or body `userId` is rejected and is never used to choose the account.

## Groups

The stored status is returned as stored. The group is separate from that status:

- `Cancelled` and `Expired` go in `cancelled`.
- `Completed` goes in `past`. Any other status goes in `past` when `checkOut` is today or earlier. Today is the UTC calendar date, because a hotel has no time zone. Check-out is not a night, so a stay whose check-out date is today is past.
- Every remaining reservation goes in `upcoming`. A `Pending Payment` reservation with a future check-out stays upcoming even after its payment window has passed, until its stored status changes.

`upcoming` is ordered by check-in, then id. `past` is ordered by check-out descending, then id. `cancelled` is ordered by creation time descending, then id. An account with no reservations gets all three arrays empty.

## Details

`GET /api/hotel-bookings/:id` returns the same reservation fields: reference, status, hotel id, current hotel name, the city and country copied onto the reservation, dates, nights, rooms with guest counts and snapshotted prices, total, hold deadline, confirmation time, and creation time. The account id and payment id are not returned. The total is the stored total, not a price read from the room again.

A registered user can read only their own reservation. Another user's id, a missing id, and a malformed id all return `404`. An administrator can read any reservation. Other roles receive `403`.

If the hotel record has been removed, `hotelName` is null and the rest of the stored reservation is still returned.
