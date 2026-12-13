# GEN-01 In-App Notification Audit

## Requirement

The system provides authenticated notification lists, unread counts, and mark-as-read behavior for booking confirmation, cancellation and refund, flight schedule changes, and account/provider suspension.

## Finding and implementation

- The inbox lists the authenticated user's notifications newest first, returns that user's unread count, and marks a notification read only when it belongs to that user. The frontend shows the inbox and unread badge for authenticated roles.
- Producers persist in-app notifications for booking confirmation, refund status changes, airline flight cancellations/schedule changes, and administrator account/provider suspension.
- Revalidation found that direct traveler-initiated cancellations through the shared paid-booking cancellation service did not notify the affected traveler. The service now creates an idempotent `booking_cancellation` notification for both flight and hotel cancellations after the cancellation transaction commits. The event ID derives from booking type, booking ID, and cancellation timestamp, so retries do not duplicate it.
- Notification persistence is best-effort after cancellation: failure is logged and does not cause a completed booking cancellation to be returned as failed. A retried cancellation re-attempts the same event ID safely.

## Verification

- Backend notification producer suites: 82/82 passed across notification, admin account/provider, flight cancellation/schedule, and hotel confirmation services.
- `backend/test/payments.e2e-spec.ts`: 15/15 passed, including exactly one cancellation notification for repeated/concurrent flight and hotel cancellation requests.
- Frontend notification inbox/API/route access suites: 31/31 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome

GEN-01 is implemented and verified. In-app notification access remains scoped to the authenticated recipient.
