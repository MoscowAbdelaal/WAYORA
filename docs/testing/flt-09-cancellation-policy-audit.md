# FLT-09 Cancellation Policy Audit

**Official requirement:** An airline moderator defines refund tiers with unique integer day thresholds >= 0 and percentages from 0 through 100. A cancellation uses the tier with the greatest threshold not exceeding the remaining days; when none applies, the refund is 0%.

## Evidence

- `backend/src/modules/airlines/dto/cancellation-policy.dto.ts` and the policy service validate integer nonnegative thresholds, unique thresholds, and refund percentages in the inclusive 0–100 range. Saving replaces the complete tier list and stores it in ascending threshold order.
- `backend/src/modules/airlines/airline-cancellation-policy.service.ts` restricts updates to the assigned airline moderator, checks that the airline is active, versions policy changes, and uses a conditional update to prevent concurrent saves from claiming the same next version.
- `backend/src/modules/airlines/cancellation-refund.ts` chooses the highest eligible threshold and returns 0% when none applies or the cancellation is at/after departure. Remaining days are calendar days in the departure airport's seeded IANA time zone.
- `backend/src/modules/flights/flight-cancellation-policy.service.ts` captures and evaluates booking-time policy snapshots, so later policy edits do not retroactively change a booking's refund terms.
- `frontend/src/features/flights/manage/airline-policies.tsx` provides the moderator policy editor.

## Verification

- `flight-cancellation-policy.service.spec.ts` and `cancellation-refund.spec.ts`: 2 suites, 29 tests passed, including concurrent version saves and tier boundaries.
- `cancellation-policy.e2e-spec.ts`: 1 suite, 17 tests passed, including authentication, role, validation, and endpoint behavior.
- `airline-policies.test.tsx`: 1 file, 5 tests passed.
- Full verification previously passed on this implementation source: backend lint/build, 116 unit suites / 1,380 tests, 35 e2e suites / 503 tests; frontend lint/build and 81 test files / 535 tests.

## Outcome

FLT-09 is implemented and verified on local `develop`. No implementation gap found.
