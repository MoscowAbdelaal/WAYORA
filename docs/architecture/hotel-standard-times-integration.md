# Hotel standard times (HTL-09)

`PUT /api/hotels/:id/policies` lets the hotel moderator assigned to that hotel replace the standard check-in and check-out times. The route is the policies endpoint from the API table. This issue writes only the two clock times. Cancellation tiers remain HTL-10 and are rejected if a client sends them.

Both values are required. The representation is the same `HH:mm` string already stored on the hotel and used by itinerary activity times: `00:00` through `23:59`, no seconds, and no UTC offset. Check-out is allowed to be earlier than check-in, because a 15:00 check-in and an 11:00 check-out are the usual next-day pair. The issue does not say one must follow the other.

`GET /api/hotels/:id` returns the saved `checkInTime` and `checkOutTime`. `HotelsService.standardTimes(hotelId)` returns the same pair for booking summaries and payment policy displays. Unset times are `null`. This module does not supply a default such as 15:00.

A moderator of another hotel receives `403`. An unknown id for the assigned hotel receives `404`. Other roles receive `403`, and a missing session receives `401`.

## Assumptions

- The policies route accepts standard times, cancellation tiers, or both. Omitting tiers leaves the saved cancellation policy unchanged.
- A save of times always replaces both times. The issue does not describe clearing them back to null.
- Times are the hotel's local clock labels. No time zone is stored, because the issue does not name one.
