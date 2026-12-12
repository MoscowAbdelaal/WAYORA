# GEN-05 list pagination

GEN-05 requires every user-facing list longer than 10 rows to show a page size of 10. Existing paginated search, itinerary, blog, flight-management, and administrator list views retain their server-side pagination.

The following client-rendered lists now paginate their existing response data in groups of 10 without changing their API contracts or record ordering:

- `/flight-bookings`: the Upcoming, Past, and Cancelled groups share one page sequence over the API's established group order.
- `/hotel-bookings`: the Upcoming, Past, and Cancelled groups share one page sequence.
- Hotel moderator reservation records: the assigned hotel's returned reservations are shown 10 per page. Changing pages does not repeat the unchanged full-list request.
- `/notifications`: the inbox displays notifications 10 per page; unread counts and mark-as-read actions continue to use the existing endpoints.

Regression coverage exercises first, middle, and final pages and verifies records are neither omitted nor duplicated. `QA-0106` remains Not Run until the seeded high-volume account is checked manually in the browser.
