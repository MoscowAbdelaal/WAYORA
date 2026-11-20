# Public Hotel Ratings and Reviews (HTL-24)

`GET /api/hotels/:id/reviews` is public. Guests and registered users can read it. The response is the hotel's maintained `averageRating` and `reviewCount`, plus one page of reviews. `page` defaults to 1. `limit` defaults to 10 and cannot exceed 50. Reviews are ordered by creation time, newest first, with the review id as the tie-breaker.

A hotel with no ratings returns `averageRating: null`, `reviewCount: 0`, `items: []`, `total: 0`, and `totalPages: 0`. A missing or malformed hotel id returns 404.

Each review item is `id`, `rating`, `text`, `createdAt`, and `reply`. `reply` is null until the assigned hotel moderator saves one. A saved reply is `{ text, createdAt }`. The reservation id, reviewer account, moderator account, and payment data are not returned.

The average and the rating count are the fields `HotelReviewService` writes when a review is created, edited, or deleted. This endpoint reads those fields. It does not aggregate every rating on the public read. Hotel details (`GET /api/hotels/:id`) still aggregate the preview of the newest 20 reviews.

## Assumptions

- `reviewCount` is the number of ratings.
- An unrated hotel uses `null` for the average, not zero.
- Pagination follows GEN-05: `page`, `limit`, `total`, and `totalPages`.
