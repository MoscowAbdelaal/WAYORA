# Hotel cancellation tiers (HTL-10)

`PUT /api/hotels/:id/policies` replaces cancellation tiers when the body includes `tiers`. The assigned hotel moderator is the only role that can save them. Clock times from HTL-09 stay on the same route and are left unchanged when the body does not include them.

Each tier is `{ daysBeforeCheckIn, refundPercentage }`. Thresholds are unique whole numbers of at least 0. Percentages are numbers from 0 to 100 inclusive; decimals such as 12.5 are accepted because the issue does not require a whole percentage. Tiers are stored in ascending threshold order. Each replacement increments `version`. An empty list is a configured policy.

`evaluateHotelCancellationRefund(tiers, daysRemaining)` is the reusable calculation. `HotelCancellationPolicyService.refundFor(hotelId, daysRemaining)` loads the saved tiers and calls it. The reservation cancellation workflow should call that service. `GET /api/hotels/:id/policies/refund?daysRemaining=` returns the same result. The highest `daysBeforeCheckIn` that does not exceed `daysRemaining` applies. If none applies, `refundPercentage` is 0 and `appliedTier` is null. PAY-03 executes the Stripe refund; this issue does not.

`GET /api/hotels/:id` still returns the tiers for the details page, sorted from the largest threshold to the smallest.

## Assumptions

- `daysRemaining` is supplied by the caller. The hotel record has no time zone, so this issue does not derive the day count from a cancellation instant.
- A negative `daysRemaining` matches no tier and refunds 0%.
- Sending `tiers` without clock times does not require the HTL-09 times to be set first.
