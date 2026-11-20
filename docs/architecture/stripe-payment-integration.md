# Stripe test-mode payments (PAY-01)

Set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in `backend/.env`. Set `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` in `frontend/.env.local` before starting or building the frontend. Use keys from the same Stripe test environment, beginning with `sk_test_`, `whsec_`, and `pk_test_` respectively. Run the backend with a MongoDB replica set and seeded platform currency. Verify local webhook forwarding to `http://localhost:4000/api/payments/webhook` with the Stripe CLI and use the signing secret printed by that listener. [Stripe webhook setup](https://docs.stripe.com/webhooks)

Subscribe to snapshot events `payment_intent.created`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `refund.created`, `refund.updated`, and `refund.failed`. For local forwarding, run:

```sh
stripe listen --events payment_intent.created,payment_intent.succeeded,payment_intent.payment_failed,payment_intent.canceled,refund.created,refund.updated,refund.failed --forward-to http://localhost:4000/api/payments/webhook
```

## Checkout and confirmation

Flight checkout opens `/bookings/flight/:id/payment` after the flight summary records policy acceptance. For a hotel reservation ID from `POST /api/hotel-bookings`, open `/bookings/hotel/:id/policies` and proceed after acceptance. Both routes use Stripe Elements for card entry. The backend accepts only the booking reference for initiation and sends the client secret over a non-cacheable response. It persists the Stripe intent ID, amount, currency, status, and internal booking, owner, hold and policy-acceptance references. The redirect and Elements result update the UI to wait for webhook verification.

An intent uses the stored minor-unit amount, platform currency and `payment:<paymentId>` Stripe idempotency key. Retry reuses the same intent and rechecks the hold, owner and current policy acceptance. The payment keeps the accepted policy reference from the first issuance. [Stripe PaymentIntents](https://docs.stripe.com/payments/payment-intents) · [Stripe idempotency](https://docs.stripe.com/api/idempotent_requests)

A signed success with the complete capture amount confirms the booking and inventory in one MongoDB transaction. Flights convert both segments' held seats to booked seats. Hotels convert each matching room hold to a confirmed inventory claim. The booking status and hold deadline are checked in the same transaction. Duplicate or out-of-order deliveries cannot reconfirm a booking or downgrade its verified state. A worker checks expired intents every 30 seconds. A capture that races expiry or cancellation is recorded as `Refund Required`, and the same transaction creates a full refund request.

## Refund execution

FLT-06 writes a Pending refund with 100% of the booking's stored amount in its cancellation transaction. The execution worker acquires a database lease and then calls Stripe outside the transaction with `refund:flight:<bookingId>`. It checks for an existing matching refund before creation, including retries after Stripe's idempotency-key retention window. The worker and signed events reconcile the Stripe refund ID and result without issuing another refund. A completed refund becomes `Refunded`. Stripe's terminal failures become `Failed`. Recoverable execution failures can be retried by the worker. Refund status notifications are written after commit with a stable identity per refund and status. [Stripe refunds](https://docs.stripe.com/refunds)

FLT-26 and HTL-21 can record policy-based refunds through `RefundService.requestRefund()` in their cancellation transactions. Their server-side cancellation workflows determine the percentage and eligibility from the accepted terms. The `payments.acceptanceId` links the paid booking to `booking_policy_acceptances`, and the worker validates the request against the captured payment. A 0% refund needs no Stripe request.

## Verification scenarios

| Scenario | Expected behavior |
| --- | --- |
| Accept the terms for an active hold and submit Stripe's success test card | Checkout waits for the signed event, then the booking and its held inventory confirm together |
| Submit a Stripe decline test card | The booking stays Pending Payment and retry uses the same intent while the hold remains valid |
| Let an unpaid hold expire | Start and retry reject the booking, and the worker cancels the unpaid intent |
| Deliver success after the hold closes | The booking stays unconfirmed and a full refund is recorded for execution |
| Change a signature, amount or mode, or deliver success twice | Invalid events cannot confirm. Valid duplicates leave one payment and one inventory transition |
| Cancel a paid flight from the airline and run the worker twice | The booking shows Pending refund first, then the verified refund result, with one Stripe refund |

Use the [Stripe test card scenarios](https://docs.stripe.com/testing) in a test environment. The automated integration suite uses the Stripe SDK to sign raw webhook requests, a stub for Stripe API calls, and an isolated MongoDB replica set to verify confirmation and idempotency.
