# PAY-03 Refund Lifecycle Audit

## Requirement

Positive user/provider cancellation refunds must be requested through Stripe, persisted, shown as Pending/Refunded/Failed on booking details, and reported to the user by in-app notification.

## Implementation reviewed

- Eligible cancellations create the refund request in the same database transaction as the booking status/inventory change. The request records the amount and currency derived from the verified payment and cancellation policy.
- The scheduled refund worker validates the captured payment and refund amount, looks for an existing Stripe refund before creating one, sends a stable Stripe idempotency key, and reconciles retries/webhooks. Seeded synthetic payment IDs are deliberately not sent to Stripe.
- Refund status and safe failure information are exposed on flight/hotel booking details. Pending, successful, and failed transitions generate idempotently claimed in-app notifications.

## Verification

- `payments.e2e-spec.ts`: all 15 tests passed, covering user flight/hotel cancellations, provider cancellation, refund amount and idempotency, success/failure reconciliation, duplicate webhooks, notifications, and seeded synthetic-intent protection.
- Frontend booking/refund tests: 33 tests passed across flight booking details, payment checkout, and hotel reservation details.
- Backend and frontend lint passed; backend build passed.
- The payment E2E suite injects a deterministic Stripe test gateway and does not contact Stripe. A real Stripe test-mode refund and signed refund webhook remain unverified because they require the team's configured Stripe account credentials and webhook listener.

## Outcome

PAY-03's code paths and persisted user-facing lifecycle are implemented and automated-test verified. Overall status remains **Conditional** until the real Stripe test-mode refund/webhook round trip is exercised.
