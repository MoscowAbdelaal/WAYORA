# FLT-12 Round-Trip and Passenger Audit

**Official requirement:** Search and book a round trip as one booking with two segments, one payment, one booking reference, and whole-trip user cancellation using the outbound cancellation tier. Support adult, child, and infant pricing/seat rules with age validated from date of birth, plus an optional cabin-class search filter.

## Evidence

- `backend/src/modules/flights/flight-search.service.ts` returns outbound and return segments only when they meet the compatibility rule; each segment uses its own departure airport's local date. Optional cabin filtering is applied to both segments.
- `backend/src/modules/flight-bookings/flight-booking.service.ts` rechecks pairing and reserves both segments in one transaction. `flight-booking-summary.service.ts` combines the trip into one amount. Checkout/payment and booking reference are represented by one booking record.
- User cancellation uses the accepted outbound flight's policy snapshot for the full booking. Airline cancellation of either segment is handled by `flight-booking-cancellation.service.ts` for the entire trip, with the airline-cancellation refund rule.
- `backend/src/modules/flights/passenger-type.ts` derives the type on the departure date from date of birth, charges adults and children the cabin fare, charges infants 10%, assigns seats to adults/children only, requires an adult, and caps infants at the adult count.
- Frontend search and trip pages preserve round-trip criteria through selecting the outbound and return flights.
- `docs/api/round-trip-booking-contract.md` records the contract and explicitly identifies airline cancellation of a single segment as not precisely specified.

## Verification

- Round-trip search, search filter, passenger-type, booking, and summary unit tests: 5 suites, 101 tests passed.
- `flight-search.e2e-spec.ts` and `payments.e2e-spec.ts`: 2 suites, 57 tests passed, including round-trip search and cancellation using the accepted outbound policy.
- Search form, search page, and trip selection tests: 3 files, 32 tests passed.
- Full verification previously passed on this implementation source: backend lint/build, 116 unit suites / 1,380 tests, 35 e2e suites / 503 tests; frontend lint/build and 81 test files / 535 tests.

## Outcome: Conditional

The listed round-trip, passenger, payment, refund, and filter behaviors are implemented and verified. The workbook does not explicitly state what an airline cancelling one leg must do to the round trip; current code cancels the entire booking and applies the airline cancellation refund. The existing contract marks this detail as unresolved, so the behavior is recorded for confirmation rather than treated as an invented requirement.
