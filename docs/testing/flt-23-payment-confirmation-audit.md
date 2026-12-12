# FLT-23 payment confirmation audit

## Official requirement

After successful payment, the system must confirm the flight booking, convert held seats to booked seats, provide a unique booking reference, show a confirmation page, send an in-app notification with booking details, and offer a downloadable PDF e-ticket.

## Findings and evidence

- `PaymentBookingService.confirmFlight` changes only an active `Pending Payment` booking to `Confirmed` and converts outbound and return held seats to booked seats in the payment transaction.
- Flight booking creation assigns a unique booking reference before payment. The reference has a unique partial index, and collisions are retried.
- The checkout displays success only after the server verifies payment and returns the booking as confirmed. It links to the flight booking details page.
- The original payment callback notified confirmed hotel reservations but did not notify flight travelers. This gap is fixed: successful flight payment now creates an in-app booking confirmation with reference, flight number and route(s), seats/passengers, and total. Its stable event ID makes webhook retries idempotent.
- Confirmed/Completed flight bookings expose an owner/admin-protected on-demand PDF e-ticket. It includes the reference, itinerary and local times, passenger details, a Code 39 barcode, and one-way/round-trip labels with directional arrows. Pending, expired, cancelled, and unauthorized bookings cannot download it.

## Verification

- Backend unit suite: 116 suites / 1,381 tests passed.
- Backend e2e suite: 35 suites / 505 tests passed. The success case confirms booked-seat counters and exactly one detailed flight notification after concurrent duplicate webhook deliveries.
- Focused frontend payment/booking tests: 2 files / 17 tests passed; frontend source was unchanged.
- Backend lint and build passed. Full frontend lint/build and its 81-file / 535-test suite had passed on the immediately preceding unchanged frontend baseline.
- Browser download limitation: a previous Safari check exposed the download control, but the running API process was stale and returned `Cannot GET`. Restart the backend built from the current source and manually verify the PDF download from a confirmed booking.

## Status

Implemented and automated checks pass. The real browser-to-current-API download remains a manual verification item because the prior API process was stale.
