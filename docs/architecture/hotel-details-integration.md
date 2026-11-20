# Hotel Details (HTL-02)

`GET /api/hotels/:id` is public. The page is `frontend/src/app/hotels/[id]`.

The response always includes the HTL-01 profile: name, address, seeded city and country names, description, photos, star classification, and amenities. Check-in time and check-out time are read from the hotel document and stay null until HTL-09 saves them. Cancellation tiers stay empty until HTL-10 saves them. Reviews are read from `reviews` by `hotelId`. The details page shows the newest 20, the total count, and the average rating. It does not create reviews.

`checkIn` and `checkOut` are optional `YYYY-MM-DD` query parameters and must be sent together, with check-out after check-in. `roomAvailability.status` is:

- `dates-required` when no dates were sent, so the page stays usable
- `unavailable` when dates were sent but no room-availability provider is registered
- `ready` when a later room module supplies `HotelRoomAvailability.roomsForStay()`

HTL-02 does not invent rooms, ratings, or cancellation tiers. Invalid hotel ids return 404. Invalid dates return 400; the page reloads the hotel without those dates and shows the validation message.

## Assumptions

The repository does not define the hotel policy or review documents yet.

- Check-in and check-out are stored as `HH:mm` strings.
- Cancellation tiers are `{ daysBeforeCheckIn, refundPercentage }`, matching the airline tier idea but counted before check-in because hotel cancellation is before check-in.
- A review document is `{ hotelId, userId, reservationId, rating, text }` in the `reviews` collection. `text` may be empty. Hotel details still read `hotelId`, `rating`, and `text`. Paginated review browsing remains HTL-24.
- The preview is capped at 20 reviews. Paginated review browsing remains HTL-24.
