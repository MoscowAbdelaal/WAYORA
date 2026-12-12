# HTL-21 Hotel Reservation Cancellation Audit

## Requirement

An authenticated registered user may cancel their own entire Confirmed hotel reservation before check-in, after viewing a refund quote calculated from the accepted hotel cancellation tiers and the full reservation total. Cancellation must set the reservation to Cancelled, release every room, and create the applicable refund. Partial cancellation is unsupported.

## Implementation reviewed

- The shared paid-booking cancellation API scopes hotel reservation lookup to the session owner. It requires a Confirmed reservation, matching successful verified payment, and the policy acceptance tied to that payment.
- The quote is calculated from the accepted cancellation-policy snapshot, the time remaining before check-in, and the complete reservation total. Same-day or later cancellation is rejected.
- Cancellation runs in a MongoDB transaction. It changes the whole reservation to Cancelled, removes every room claim, and persists a refund request when the computed refund is greater than zero. Missing or changed inventory aborts the transaction. A repeated cancellation returns the existing result/refund and cannot create another refund.
- Requests that attempt to specify a subset of rooms are rejected. A zero-value refund correctly creates no Stripe refund record.

## Verification

- `payments.e2e-spec.ts`: all 15 HTTP end-to-end tests passed. Hotel coverage verifies owner isolation, quote calculation from the accepted tier even after hotel policy changes, same-day rejection, rejection of partial cancellation and invalid lifecycle states, whole-stay room release without affecting unrelated stays, repeated-request idempotency, and zero-value refund behavior.
- `backend npm run lint` passed.
- `backend npm run build` passed.

## Outcome

HTL-21 is implemented and verified; no code change was needed.
