# Hotel search (HTL-11)

`GET /api/hotels/search` is public. Guests and registered users receive the same hotels. The branch includes the merged HTL-09 check-in times and HTL-10 cancellation tiers; this endpoint does not change those fields.

## Criteria

Send `cityId`, `countryCode`, or both. `cityId` must be an exact seeded `Cities.csv` `city_id`. `countryCode` must be an exact seeded `Countries.csv` code. When both are sent, the city must belong to that country. Display names in the criteria and in each hotel come from those records. An unknown or mismatched reference is `400`. Names such as "Cairo" are not matched.

`checkIn` and `checkOut` are `YYYY-MM-DD`. Check-out must be after check-in. Check-in cannot be before today. A hotel has no time zone, so today is the UTC calendar date. `guests` is a whole number of at least 1. `rooms` defaults to 1 when it is omitted.

## Which hotels match

Only `Active` hotels are considered. For each hotel, `HotelRoomsService.freeRoomsForHotels()` returns the rooms that are free for every night of the half-open stay `[checkIn, checkOut)`. `roomsForStay()` uses that same method, so hotel details and search stay aligned. A room qualifies when:

- its status is not deactivated;
- the union of its bookable periods covers every night, so a period that covers only the check-in date is not enough and adjacent periods are enough;
- no blocked period overlaps the stay;
- `HOTEL_ROOM_RESERVATION_GUARD.activeOverlapStatus()` does not report `Confirmed` or `Pending Payment`.

The hotel matches when at least `rooms` of those free rooms exist and the `rooms` rooms with the highest `maxOccupancy` sum to at least `guests`. Otherwise it is omitted. No match is `200` with `items: []`, `total: 0`, and `totalPages: 0`.

`HotelReservationGuard` is registered as `HOTEL_ROOM_RESERVATION_GUARD` and reports an unexpired Pending Payment hold as an overlap. Search does not query reservation or user documents, so a result cannot include a guest, account, or reservation reference. A search result is not a hold; booking checks the same availability again inside its transaction.

## Assumptions

- Today is UTC because the hotel schema has no time zone.
- Decimal guest and room counts are rejected. No maximum is defined.
- Results are ordered by hotel name, then id, and then paginated with `page` (default 1) and `limit` (default 10, maximum 50).
- Indexes are `{ status, cityId }`, `{ status, countryCode }` on `hotels`, and `{ hotelId, status }` on `hotel_rooms`.
