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

## Open requirement gap

The workbook allows cancellation by a user **or provider** for a confirmed booking/reservation. Provider flight cancellation is implemented. The hotel module has no provider-initiated confirmed-reservation cancellation route. The requirement does not define who may cancel on the hotel's behalf, refund amount/policy, or required guest notification. Those business rules are needed before adding that operation; hotel deactivation remains separate and does not cancel existing reservations.

The flight provider-cancellation workflow also closes unpaid bookings as `Expired` before the original payment-hold deadline. This is necessary to prevent payment for a cancelled flight and uses an allowed terminal status, but the workbook associates `Expired` with hold timeout without specifying this provider-cancellation case. Existing behavior is documented pending clarification.

## Verification

- Focused backend unit/service suites: 7 suites, 62 tests passed (hotel lifecycle matrix, expiry, confirmation, completion; flight booking creation/completion and flight cancellation service).
- Flight provider-cancellation and payment e2e suites: 2 suites, 26 tests passed.
- Cancellation-policy e2e suite: 1 suite, 17 tests passed.
- Full backend suite on the same source snapshot: 118 suites, 1,401 tests passed; backend lint/build passed.
- Full frontend suite on the same source snapshot: 83 files, 567 tests passed; frontend lint and Webpack production build passed.
- No browser-specific work is required for this backend lifecycle; live payment-provider behavior was not exercised.

## Files changed

- `docs/architecture/flight-status-lifecycle.md`
- `docs/requirements-validation/wayora-requirements-validation.canvas.tsx`
- `docs/testing/gen-11-booking-lifecycle-audit.md`
