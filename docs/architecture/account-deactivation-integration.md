# ACC-12 Account Deactivation Integration Contract

The account endpoint and service are prepared in the Users module. The flight and hotel booking modules must provide the `UPCOMING_CONFIRMED_BOOKING_CHECKER` integration before the endpoint can deactivate accounts. Without that provider, the endpoint returns `503 Service Unavailable` and leaves the account unchanged.

## Booking integration

Implement `UpcomingConfirmedBookingChecker.hasUpcomingConfirmedBooking(userId, asOf)` using the real flight booking and hotel reservation models. Return `true` when either model has at least one booking for that user which is both Confirmed and upcoming according to its authoritative flight departure or hotel stay dates. The account service calls this check before changing account status, preserves all booking and payment records, and rejects deactivation with `409 Conflict` when it returns `true`.

The adapters must use the booking modules' actual field names, date semantics and status enums; this contract intentionally does not introduce alternate booking schemas or status values. Booking confirmation flows should also verify account eligibility so a confirmation cannot race with deactivation.

## Public content integration

- Blog post and public itinerary list/detail queries should call `isPublicContentAuthorVisible(author.status)` and exclude records whose author is deactivated.
- Comment and review presenters should call `publicAuthorLabel(author.name, author.status)`, which displays `Deleted user` while preserving the comment/review record.
- Existing content from Suspended accounts stays visible; ACC-16 requires that behavior.

The helpers live in `backend/src/modules/users/deactivation-integration.ts`. Until the blog, itinerary and review modules consume these helpers, the endpoint alone cannot enforce their public visibility behavior.
