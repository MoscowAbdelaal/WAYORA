# ACC-17 Administrator Booking List Audit

**Official requirement:** Administrators can view a read-only list of all flight and hotel bookings, including reference, user, provider, service dates, amount, and status, filtered by booking type, status, and date range.

## Evidence

- `backend/src/modules/admin/admin-bookings.controller.ts` exposes only `GET /api/admin/bookings` and requires the Administrator role. There are no booking write routes under this controller.
- `backend/src/modules/admin/admin-bookings.service.ts` merges both source records, supports per-type queries, combined pagination, and inclusive service-date overlap filters.
- `backend/src/modules/flight-bookings/flight-booking-admin-read.adapter.ts` projects flight booking references, users, airlines, service dates, stored amount/currency, and source status.
- `backend/src/modules/hotel-bookings/hotel-reservation-admin-read.adapter.ts` projects hotel reservation references, users, hotels, check-in/out dates, stored amount/currency, and source status.
- `backend/src/app.module.ts` imports both source modules into `AdminModule` and binds their exported adapters to both ACC-17 read repository tokens. The former 503 wiring blocker is resolved.
- `backend/src/modules/admin/admin-booking-read-adapters.integration.spec.ts`, `backend/src/modules/admin/admin-bookings.service.spec.ts`, and `backend/test/admin-bookings.e2e-spec.ts` cover source data projection, filters/pagination, validation, authorization, and absence of mutation routes. `backend/test/app.e2e-spec.ts` verifies both production adapters resolve from `AppModule`.
- `docs/architecture/admin-booking-read-adapters.md` describes the source-owned contract. `docs/architecture/role-dashboards-admin-moderation.md` and `docs/architecture/m2-ui-07-backend-coordination.md` were corrected to distinguish the resolved list wiring from the still-separate detail-navigation limitation.

## Scope note

The dashboard overview row currently shows the booking reference but does not provide source booking IDs needed to link to existing booking-detail routes. ACC-17 asks for a read-only list; this does not prevent listing the required fields. Source-ID detail navigation remains a separate integration item and is not claimed complete here.

## Verification

- Focused ACC-17 verification: adapter/service integration 2 suites / 9 tests; admin HTTP and AppModule e2e 2 suites / 10 tests passed.
- Full backend verification: lint and Nest build passed; 116 unit suites / 1,380 tests passed; 35 e2e suites / 503 tests passed.
- Full frontend verification: lint and production build passed; 81 test files / 535 tests passed.

## Outcome

ACC-17 behavior is implemented. The read-only listing and production adapter wiring are verified. Stable source booking IDs for overview detail links remain outside the ACC-17 list behavior.
