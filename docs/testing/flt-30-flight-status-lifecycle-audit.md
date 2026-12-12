# FLT-30 flight status lifecycle audit

## Official requirement

Flights use Scheduled, Cancelled, and Departed statuses. A flight becomes Departed after its departure time; only Scheduled flights are searchable, editable, or bookable.

## Findings and evidence

- The schema enum allows only the three required values; creation defaults to Scheduled.
- Effective status is Departed at or after the UTC departure instant, even before the background job runs.
- A scheduled job persists Departed for overdue Scheduled flights. Its conditional update is idempotent and leaves Cancelled, already Departed, and future flights unchanged.
- Search uses a bookable filter requiring `status: Scheduled` and `departureTime > now`.
- Editing, cabin/baggage changes, cancellation, booking holds, payment confirmation, and seat selection enforce effective Scheduled state in backend checks/atomic query filters.

## Verification

- Revalidation on `develop` (2026-12-12): `flight-status.spec.ts` and `flight-status-enforcement.spec.ts` passed (2 suites / 47 tests). They cover statuses/transitions, exact departure boundary, scheduled and overdue behavior, operation rejection, search exclusion, and job idempotency.
- `flight-editing.e2e-spec.ts` and `flight-search.e2e-spec.ts` passed (2 suites / 70 tests).
- Full backend suite on the same source snapshot: 118 suites / 1,401 tests passed; backend lint and build passed.
- Full frontend suite on the same source snapshot: 83 files / 567 tests passed; frontend lint and Webpack production build passed.

## Status

Implemented and verified.
