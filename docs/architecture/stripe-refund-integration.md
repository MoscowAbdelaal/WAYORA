# Stripe refund processing (PAY-03)

## Cancellation and calculation

An owner can preview the refund at `GET /api/flight-bookings/:id/cancellation-quote` or `GET /api/hotel-bookings/:id/cancellation-quote`. The corresponding `POST .../:id/cancel` calculates it again and cancels the whole booking. The customer has to own a Confirmed booking with a matching verified payment. The payment's acceptance receipt supplies the cancellation tiers.

- A flight can be cancelled before outbound departure. The outbound policy determines the percentage for the whole booking, including a return segment. FLT-09 counts calendar days in the outbound airport's time zone. Cancellation releases booked seats and clears seat assignments for this booking.
- A hotel can be cancelled before the check-in calendar date. The reservation stores calendar dates and has no hotel time zone, so the cutoff and whole-day count use UTC, matching the reservation's date-based lifecycle. Cancellation releases all rooms claimed by the reservation.
- PAY-03 rounds the paid amount times the percentage to the nearest minor unit. The cancellation commits for a zero or rounded-zero refund and leaves no refund record. Airline-initiated FLT-06 cancellations and a late captured payment request 100%.

The booking transition, inventory release, and any positive refund request commit in a single MongoDB transaction. A repeated owner cancellation returns the stored cancellation time and amount with the latest refund status. If payment verification, matching policy data, or an inventory update fails, the booking remains unchanged.

## Stripe execution and notification

The worker uses the shared `refunds` collection, leases each due request, verifies the amount against the matching captured payment and platform currency, and sends the stored key `refund:<type>:<bookingId>` to Stripe. A signed webhook reconciles the current Stripe refund, so a lost response or a duplicate event cannot cause a second refund. The Stripe identifier, attempts, and failure reason are recorded on the same request. A verified terminal failure stays `Failed`. A transport error or ambiguous outcome stays `Pending` during reconciliation. [Stripe Refunds API](https://docs.stripe.com/api/refunds/create)

The worker delivers the requested notification even if a signed event settled the refund before the next worker run. The terminal status sends a separate update. Both use a stable notification ID. Booking details and `GET /api/refunds/:id` expose the stored `Pending`, `Refunded`, or `Failed` status to the owner and administrators.

## Verification scenarios

| Scenario | Expected result |
| --- | --- |
| Cancel a paid round trip after the airline changes its tiers | Both cabins are released and the accepted outbound tier determines the single refund |
| Cancel a paid hotel booking with a zero or rounded-zero amount | Room inventory is released and Stripe receives no refund |
| Refund succeeds or Stripe reports a terminal failure | Booking details reflect the outcome and the user receives one requested notification and one outcome notification |
| Repeat cancellation or deliver a refund webhook twice | The original booking transition and single refund request are preserved |
| Cancel after the cutoff, before payment, or as a different user | The API rejects the request and leaves the booking and inventory unchanged |
| Lose Stripe's response after it accepts a refund | The worker keeps the request Pending and reconciles the original refund before attempting another create |

For hosted testing, use the [PAY-01 test-mode setup](stripe-payment-integration.md) and Stripe test credentials. Automated integration tests use signed webhook fixtures, a Stripe API stub, and a MongoDB replica set.
