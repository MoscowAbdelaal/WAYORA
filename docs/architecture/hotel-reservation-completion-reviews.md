# Hotel Reservation Completion and Reviews (HTL-23)

A confirmed reservation becomes `Completed` when its check-out date is today or earlier in UTC. Check-out is not a night, the same rule used when a reservation is grouped as past. A minute job scans due confirmed reservations and updates each one only while its status is still `Confirmed` and its check-out date is due. Submitting a review runs that same update for the one reservation first. Running either path again changes nothing. `Pending Payment`, `Cancelled`, `Expired`, and an already completed reservation stay as they are. Completing a stay does not release the room claims recorded at confirmation.

`POST /api/hotel-bookings/:id/review` is limited to the registered owner. The owner comes from the session. The body accepts `rating` and an optional `text`. The rating is a whole number from 1 to 5. The text is trimmed and cannot exceed 1,000 characters. Omitting the text stores an empty review. A reservation that is not `Completed` returns `409`. Another user's reservation returns `404`.

The `reviews` collection stores one document per reservation. `reservationId` is unique, so several rooms on one reservation still produce one review. A second submission returns `409`. `PATCH /api/reviews/:id` lets the owner change the rating, the text, or both. `DELETE /api/reviews/:id` lets the owner or an administrator delete it. Another user's review returns `404`.

The owner’s `GET /api/hotel-bookings/:id` response includes the review they submitted with that reservation. This gives the reservation details page the review id needed by the existing edit and delete endpoints. The review payload is omitted from administrator and other-user responses. The traveler can edit, request deletion with an in-page confirmation, or submit a replacement after deletion.

Each successful create, edit, and delete rewrites `averageRating` and `reviewCount` on the hotel from an aggregation of that hotel's reviews, inside the same transaction as the review change. Concurrent review writes conflict on the hotel document and the retried transaction reads the reviews that committed. `GET /api/hotels/:id` still aggregates the same reviews for the public average and the newest 20. Paginated review browsing remains HTL-24.

## Assumptions

- The checkout date has passed when that UTC calendar date is today or earlier, because checkout is not a night.
- An administrator may delete any review, matching the API table. Editing stays with the owner.
- A review does not store a guest name. The reservation already stores adult counts and child ages.
- Hotel details keep aggregating reviews on read. The stored hotel average is the copy rewritten by the review transaction.
- Public paginated review listing remains HTL-24 and is not part of this change.
