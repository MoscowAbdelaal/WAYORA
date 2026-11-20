# Hotel moderator reservation list (HTL-22)

`GET /api/hotels/:id/reservations` is for the hotel moderator assigned to that hotel. The assignment is the `assignedProviderId` stored on the moderator's account. The hotel id in the path is used only after it matches that assignment. A query `userId` cannot choose an account or a hotel.

A moderator asking for a different hotel, or a moderator with no assignment, receives `403`. An id that is not a hotel id receives `404`. If the assigned hotel record has been removed, the response is also `404`. Registered users, administrators, and airline moderators are not allowed to call this route.

Each item returns the reservation reference, the status currently stored on the reservation, the check-in and check-out dates, and the guests already saved on each room: the adult count and the child ages. Guest account names, email addresses, and payment records are not included. Reservations are ordered by check-in, then id. A hotel with no reservations returns `{ items: [] }`.
