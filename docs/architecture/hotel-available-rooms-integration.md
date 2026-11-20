# Available rooms for a stay (HTL-15)

`GET /api/hotels/:id/rooms/available` is public. It returns the rooms a guest can choose for one hotel and one stay. It does not create a reservation or a payment hold.

## Dates and price

`checkIn` and `checkOut` use the same checks as hotel search (`stayDateProblems`). Check-out must be after check-in, both dates must be real calendar dates, and check-in cannot be before today. Today is the UTC calendar date because a hotel has no time zone. Those checks run before any nightly price is multiplied.

`stayNights` counts the half-open range `[checkIn, checkOut)`. A stay from 1 December through 4 December is 3 nights. `totalStayPrice` is the room's current `pricePerNight` multiplied by that count. The price is the value stored on the room, in minor units of that room's currency.

## Which rooms are returned

The list comes from `HotelRoomsService.freeRoomsForHotels()`, which hotel search also uses. A room is returned when it is not deactivated, its bookable periods cover every night, no block overlaps the stay, and the reservation guard does not report `Confirmed` or `Pending Payment`. A room that is free only on the check-in date is omitted. An active hotel with no free room returns `200` and `rooms: []`. A deactivated hotel also returns an empty room list.

Omit `roomIds` to receive every choosable room. Send one or more `roomIds` to price that selection. If any selected room is not in the free list, the response is `400` and no stay price is returned for the selection. Send `guests` with `roomIds` when the selection must fit that many people; the rooms' combined `maxOccupancy` has to be at least `guests`. `guests` does not remove rooms from the open list, because several rooms can share one party.

## Location

The hotel's `cityId` and `countryCode` are the HTL-01 references. Display names are read from the seeded `cities` and `countries` collections and returned once on the hotel result. Room objects do not include a city or country.

## Assumptions

- The booking module registers `HOTEL_ROOM_RESERVATION_GUARD` and reports unexpired Pending Payment holds. Until then, no reservation documents exist, so none are excluded.
- A result is not a hold. Reservation creation must check the same availability again.
