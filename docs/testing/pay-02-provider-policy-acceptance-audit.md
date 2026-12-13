# PAY-02 Provider Policy Acceptance Audit

## Requirement

Before payment, the user must see the airline cancellation and baggage policies or the hotel's cancellation policy and check-in/check-out times, explicitly accept them, and have that acceptance stored with a timestamp. Payment must remain blocked until acceptance.

## Implementation reviewed

- The booking policy endpoint returns current provider terms for each flight segment or the booked hotel, tied to a revision hash. The frontend renders those terms and leaves the acceptance control unchecked; payment navigation is disabled until the user checks it and submits.
- The acceptance endpoint requires the exact JSON boolean `true` and the reviewed revision. It persists one timestamped receipt and a snapshot of the presented terms. Retries for the same revision preserve the original timestamp. A stale revision is rejected and the UI reloads the terms with the checkbox reset.
- Payment creation calls `assertAcceptedForPayment` using the authenticated booking owner and requires an acceptance for the current revision and an open payment hold.

## Verification

- `booking-policies.e2e-spec.ts`: 2 tests passed, covering flight and hotel terms, rejecting missing/invalid acceptance, payment gating, timestamped snapshot persistence, idempotent receipt retries, stale policy revision rejection, and expired-hold rejection.
- `payments.e2e-spec.ts`: 15 tests passed, exercising policy acceptance as part of flight/hotel payment creation and confirmation flows.
- Frontend `provider-policy-review.test.tsx` and `booking-summary-view.test.tsx`: 2 tests passed, including disabled acceptance until checked, displayed hotel terms, and fresh acceptance after policy changes.
- Backend lint/build and frontend lint passed.

## Outcome

PAY-02 is implemented and verified; no code change was needed.
