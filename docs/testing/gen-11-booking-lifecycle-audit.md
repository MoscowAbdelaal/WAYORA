# GEN-11: Booking and reservation lifecycle

## Requirement

Flight bookings and hotel reservations follow `Pending Payment → Confirmed → Completed`, with `Pending Payment → Expired` and `Confirmed → Cancelled` as the only terminal alternatives.

## Revalidation finding

Both booking modules enforce status changes using conditional writes, so concurrent jobs, cancellation, and payment confirmation cannot reopen terminal records. Hotel reservations also share an explicit transition table. Flight booking transitions are enforced through status-qualified updates in the payment, expiry, cancellation, and completion services.

### Flight bookings

- Booking creation starts in `Pending Payment`.
- Verified payment confirms only an active `Pending Payment` booking; expired or otherwise closed bookings cannot be confirmed.
- The hold job expires only `Pending Payment` records whose deadline has passed and releases inventory in the transaction.
- User cancellation updates only `Confirmed` bookings to `Cancelled`; provider flight cancellation moves confirmed bookings to `Cancelled` and closes unpaid bookings as `Expired` because the flight cannot be paid for.
- Completion updates only `Confirmed` bookings after the arrival of every flight segment, including the return leg of a round trip.

### Hotel reservations

- Creation starts in `Pending Payment`; verification requires an unexpired hold and accepted policy before confirmation.
- The hold job changes only overdue `Pending Payment` records to `Expired` and releases every room claim atomically.
- Completion changes only `Confirmed` reservations with check-out on or before the current UTC date.
- User cancellation changes only `Confirmed` reservations to `Cancelled`.

## Hotel provider cancellation

The earlier audit treated the hotel provider-cancellation details as unspecified. Rechecking the official workbook together with PAY-03 and its linked issue #57 resolves that gap:

- The hotel moderator assigned to the reservation's hotel may cancel a confirmed reservation. The moderator assignment is taken from the authenticated account, and other hotels are concealed as not found.
- Provider cancellation requests a 100% refund through the shared refund service, records the provider cancellation reason, releases every claimed room in the same transaction, and notifies the guest in-app.
- The endpoint is replay-safe: retries return the original result without creating a second refund or notification.
- The existing hotel moderator reservations dashboard exposes the cancellation action only on confirmed reservations. Confirmation clearly states that the guest receives a full refund.
- User cancellation retains its existing provider-tier refund behavior. Provider cancellation and hotel deactivation remain separate operations.

Implementation: `POST /api/hotel-bookings/{id}/provider-cancel`; see `docs/testing/gen-11-hotel-provider-cancellation-ui.md` for Swagger and UI verification.

The flight provider-cancellation workflow also closes unpaid bookings as `Expired` before the original payment-hold deadline. This is necessary to prevent payment for a cancelled flight and uses an allowed terminal status, but the workbook associates `Expired` with hold timeout without specifying this provider-cancellation case. Existing behavior is documented pending clarification.

## Verification

The pre-change develop snapshot had passing lifecycle/payment suites and full CI as recorded below. This branch adds focused end-to-end authorization, refund, inventory, notification, replay, and dashboard coverage; final verification is pending the GitHub Actions result for the PR head. Do not mark GEN-11 fully verified or merge until all required checks pass on that exact commit. Owner UI verification is also pending.

- Focused backend unit/service suites: 7 suites, 62 tests passed (hotel lifecycle matrix, expiry, confirmation, completion; flight booking creation/completion and flight cancellation service).
- Flight provider-cancellation and payment e2e suites: 2 suites, 26 tests passed.
- Cancellation-policy e2e suite: 1 suite, 17 tests passed.
- Full backend suite on the same source snapshot: 118 suites, 1,401 tests passed; backend lint/build passed.
- Full frontend suite on the same source snapshot: 83 files, 567 tests passed; frontend lint and Webpack production build passed.
- The refund is handed to the existing shared refund worker; live Stripe execution is not exercised by these tests.
- Flight provider cancellation still closes unpaid bookings as `Expired` before the original payment-hold deadline. This terminal-state behavior remains documented pending clarification because GEN-11 ties `Expired` to hold timeout.

## Files changed

- `docs/architecture/flight-status-lifecycle.md`
- `docs/requirements-validation/wayora-requirements-validation.canvas.tsx`
- `docs/testing/gen-11-booking-lifecycle-audit.md`
