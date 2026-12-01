# Hotel discovery and assigned-hotel management

Travelers search at `/hotels/search`. The form is a GET request, so the destination, dates, guests, room count, filters, and sort stay in the address. Check-in must be a real date that is not before today (UTC), check-out must be after check-in, and guests must be a whole number of at least 1. A city id or a two-letter country code is required. Price, rating, and sort rules match hotel search: prices are minor units, rating is 1 to 5, and order is sent only with `price` or `rating`.

The result list is the search response. It shows how many rooms are free for those exact dates. It does not invent a nightly price, because the search item does not include one. Price filters still run on the server. No matches stay an empty result. An API failure stays an error, separate from that empty result.

Hotel details keep the same query. When both dates are present and the hotel details call accepts them, rooms come from `GET /api/hotels/:id/rooms/available`. That list is the only one treated as free for the stay, including its nightly price and stay total. If that call fails, the page shows the error and does not fall back to another room list. A room link goes to `/hotel-bookings/new` with `hotelId`, `checkIn`, `checkOut`, `guests`, `rooms`, and `roomId`. That screen belongs to the reservation flow. This page does not create a reservation or a payment.

`/hotels/manage` reads `assignedProviderId` from `GET /api/auth/me`. The address is not a source of ownership. A signed-out visitor, a non-moderator, and a moderator with no assignment do not get the editor. Profile edits, photos, check-in and check-out times, rooms, bookable periods, blocked dates, deactivation, deletion, and date-range status all call the existing hotel endpoints. A 403 or other API error is shown, and deactivation and deletion ask for confirmation first. A hotel reply on a review is shown when the details payload includes one. This screen does not compose a reply.

Dashboard shells and reservation checkout are separate screens. This UI does not add a second room form there.
