# FLT-26 flight cancellation audit

## Official requirement

Registered users can cancel their own Confirmed flight booking before departure after viewing the refund amount computed from the airline cancellation tiers and confirming. Cancellation after departure is blocked.

## Findings and evidence

- The quote and cancellation endpoints require an authenticated Registered User. Lookup includes the authenticated user ID, so another traveler receives 404.
- The refund calculation uses the cancellation policy snapshot accepted with the successful payment, rather than a later airline policy edit.
- The flight policy evaluator checks departure time and airport time zone; cancellation at or after departure is rejected.
- A transaction marks the booking Cancelled, releases booked seats on outbound and return legs, removes seat assignments, and requests a refund when the calculated amount is positive.
- Repeat and concurrent cancellation requests return the existing cancellation result and do not create duplicate refunds.
- The frontend presents the quote before enabling confirmation.

## Verification

- `backend/test/payments.e2e-spec.ts` covers wrong-owner rejection, after-departure rejection, the accepted-tier refund calculation, two-leg seat restoration, concurrent/repeated cancellation, and refund processing.
- Full backend verification passed: 116 unit suites / 1,381 tests and 35 e2e suites / 505 tests.
- Full frontend verification passed: 81 test files / 537 tests; lint passed and the production build passed with Webpack.

## Status

Implemented and verified. No code change was needed for this requirement.
