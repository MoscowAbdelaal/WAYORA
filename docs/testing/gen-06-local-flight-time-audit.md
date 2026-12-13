# GEN-06: Airport-local flight times

## Requirement

Show flight times in the local time zone of each airport.

## Revalidation finding

Backend flight search and detail services already convert UTC instants to local wall-clock values using airport reference records and their IANA zones. The flight search/details UI and the e-ticket PDF already display those local values. The revalidation found that the booking review and traveler booking history/details still formatted raw timestamps in UTC or the browser's zone.

## Change

- Added a shared formatter that resolves the airport's IANA time zone from the seeded airport list and formats the UTC instant with its local date, time, zone abbreviation, and IANA zone ID.
- Updated the flight booking summary, booking list, and booking details to show departure time at the departure airport and arrival time at the arrival airport.
- When airport reference data or its zone is unavailable, display “Local time unavailable” instead of silently substituting UTC or the browser zone.
- Kept API and backend booking payloads unchanged. Flight schedules remain stored as UTC instants.

## Verification

- Frontend focused tests: 4 files, 23 tests passed.
- Frontend full suite: 83 files, 566 tests passed.
- Frontend lint: passed.
- Frontend production build: passed with `npx next build --webpack`. The default Turbopack build could not bind a worker port in this environment (`Operation not permitted`); the supported Webpack builder completed successfully.
- Backend full suite: 116 suites, 1,389 tests passed.
- Backend lint: passed.
- Backend build: passed.
- Automated timezone assertions cover Cairo and London in winter, and missing airport-zone behavior. No live seeded-data/browser check was performed.

## Files

- `frontend/src/lib/utils/flight-format.ts`
- `frontend/src/lib/utils/flight-format.test.ts`
- `frontend/src/features/bookings/booking-summary-view.tsx`
- `frontend/src/features/bookings/booking-summary-view.test.tsx`
- `frontend/src/app/flight-bookings/summary/page.tsx`
- `frontend/src/features/bookings/flight-booking-records.tsx`
- `frontend/src/features/bookings/flight-booking-records.test.tsx`
- `docs/requirements-validation/wayora-requirements-validation.canvas.tsx`
- `docs/testing/gen-06-local-flight-time-audit.md`
