# Stripe test-mode payments (PAY-01)

Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in `backend/.env`. Set `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` in `frontend/.env.local` before starting or building the frontend. Use keys from the same Stripe test environment, beginning with `sk_test_`, `whsec_`, and `pk_test_` respectively. Run the backend with a MongoDB replica set and seeded platform currency. Verify local webhook forwarding to `http://localhost:4000/api/payments/webhook` with the Stripe CLI and use the signing secret printed by that listener. [Stripe webhook setup](https://docs.stripe.com/webhooks)

Subscribe to snapshot events `checkout.session.completed`, `payment_intent.created`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `refund.created`, `refund.updated`, and `refund.failed`. For local forwarding, run:

```sh
stripe listen --events checkout.session.completed,payment_intent.created,payment_intent.succeeded,payment_intent.payment_failed,payment_intent.canceled,refund.created,refund.updated,refund.failed --forward-to http://localhost:4000/api/payments/webhook
```

## Checkout and confirmation

Flight checkout opens `/bookings/flight/:id/payment` after the flight summary records policy acceptance. For a hotel reservation ID from `POST /api/hotel-bookings`, open `/bookings/hotel/:id/policies` and proceed after acceptance. New payment attempts redirect to Stripe-hosted Checkout. The backend accepts only the booking reference, creates a server-priced Checkout Session, persists its ID and version, and returns the hosted URL in a non-cacheable response. The frontend uses server-configured `FRONTEND_URL` for the safe success and cancellation destinations. On return with a Checkout Session ID, the page asks the authenticated backend to reconcile the payment using the Checkout Session already stored for that payment. The backend retrieves that session from Stripe, validates that it is complete, paid, test-mode, and linked to the same payment, then retrieves and validates its PaymentIntent and runs the existing amount, hold, and inventory checks. The signed `checkout.session.completed` webhook uses the same settlement path. The page polls the backend payment status before showing success. Existing PaymentIntent attempts created before this change remain available through the legacy Elements path.

Each Checkout Session uses the stored minor-unit amount and platform currency, and has a versioned `checkout:<paymentId>:v<version>` Stripe idempotency key. Retry reuses an open session; an expired session gets a new version while the hold remains active. The PaymentIntent created by Checkout carries the internal payment ID as metadata. The payment keeps the accepted policy reference from the first issuance. [Stripe Checkout](https://docs.stripe.com/checkout/quickstart) · [Stripe idempotency](https://docs.stripe.com/api/idempotent_requests)

A signed success with the complete capture amount confirms the booking and inventory in one MongoDB transaction. Flights convert both segments' held seats to booked seats. Hotels convert each matching room hold to a confirmed inventory claim. The booking status and hold deadline are checked in the same transaction. Duplicate or out-of-order deliveries cannot reconfirm a booking or downgrade its verified state. A worker checks expired intents every 30 seconds. A capture that races expiry or cancellation is recorded as `Refund Required`, and the same transaction creates a full refund request.

## Refund execution

FLT-06 writes a Pending refund with 100% of the booking's stored amount in its cancellation transaction. The execution worker acquires a database lease and then calls Stripe outside the transaction with `refund:flight:<bookingId>`. It checks for an existing matching refund before creation, including retries after Stripe's idempotency-key retention window. The worker and signed events reconcile the Stripe refund ID and result without issuing another refund. A completed refund becomes `Refunded`. Stripe's terminal failures become `Failed`. Recoverable execution failures can be retried by the worker. Refund status notifications are written after commit with a stable identity per refund and status. [Stripe refunds](https://docs.stripe.com/refunds)

The owner cancellation routes calculate the refund from the terms linked by `payments.acceptanceId`. They record a positive refund through `RefundService.requestRefund()` in the cancellation transaction. The worker revalidates the amount against the captured payment. [Refund workflow and verification](stripe-refund-integration.md)

## Verification scenarios

| Scenario                                                                       | Expected behavior                                                                                          |
| ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| Accept the terms for an active hold and complete Stripe's hosted test checkout | Checkout waits for the signed event, then the booking and its held inventory confirm together              |
| Cancel hosted Checkout or use a Stripe decline test card                       | The booking stays Pending Payment and retry resumes the active hosted session while the hold remains valid |
| Let an unpaid hold expire                                                      | Start and retry reject the booking, and the worker cancels the unpaid intent                               |
| Deliver success after the hold closes                                          | The booking stays unconfirmed and a full refund is recorded for execution                                  |
| Change a signature, amount or mode, or deliver success twice                   | Invalid events cannot confirm. Valid duplicates leave one payment and one inventory transition             |
| Cancel a paid flight from the airline and run the worker twice                 | The booking shows Pending refund first, then the verified refund result, with one Stripe refund            |

Use the [Stripe test card scenarios](https://docs.stripe.com/testing) in a test environment. The automated integration suite uses the Stripe SDK to sign raw webhook requests, a stub for Stripe API calls, and an isolated MongoDB replica set to verify confirmation and idempotency.
