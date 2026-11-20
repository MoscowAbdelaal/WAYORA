# Hotel Moderator Review Replies (HTL-26)

`POST /api/reviews/:id/reply` lets the hotel moderator assigned to a hotel reply to one of that hotel's reviews. The review id is the only identifier the client sends. The service loads the review, then loads `assignedProviderId` from the moderator's account. Those two hotel ids must match. A hotel id in the body is rejected.

The reply is stored on the review. A review can have one reply. Sending another reply returns `409` and leaves the saved reply unchanged. The reply text is required. It is trimmed, and it cannot be empty or longer than 1,000 characters.

The response is the saved reply: the review id, the text, and the time it was saved. `GET /api/hotels/:id/reviews` and the hotel details preview return that reply beside the review as `{ text, createdAt }`. Until a reply exists, `reply` is null. The moderator account id is stored with the reply and is not returned.

A missing or malformed review id returns `404`. A moderator assigned to a different hotel, or a moderator with no assignment, returns `403`. Other roles return `403`. A missing session returns `401`.

## Assumptions

- One reply is stored per review. Replacing, editing, or deleting a reply is outside this requirement.
- The reply uses the same 1,000-character cap as a guest review.
- An unrelated hotel returns `403` because the review is already public. A review that does not exist returns `404`.
- The moderator account id is kept for the association and is omitted from public review reads.
