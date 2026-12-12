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

- `flight-status.spec.ts` and `flight-status-enforcement.spec.ts`: 2 suites / 47 tests passed. They cover statuses/transitions, exact departure boundary, scheduled and overdue behavior, operation rejection, search exclusion, and job idempotency.
- Related flight editing and search e2e suites are covered by full backend verification: 116 unit suites / 1,381 tests and 35 e2e suites / 505 tests passed.
- Full frontend suite passed (81 files / 537 tests), frontend lint passed, and Webpack production build passed.

## Status

Implemented and verified.
