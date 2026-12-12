# FLT-29 airline flight manifest audit

## Official requirement

Airline moderators can view per-flight bookings with reference, passenger names, cabin, seats, and status; see seats remaining by cabin; and view or export the passenger list as CSV.

## Findings and evidence

- The manifest endpoint is restricted to airline moderators and scopes each flight to the moderator's persisted airline assignment. Another airline's flight returns the same 404 as a missing flight.
- The manifest contains booking references, passenger names, cabin, seat assignments, status, and per-cabin remaining seats. It does not return emails, account identifiers, payment details, or prices.
- The CSV endpoint is protected by the same assignment check, includes travelling passengers, and handles CSV escaping and spreadsheet formula values safely.
- The moderator dashboard displayed the manifest but did not expose the existing CSV endpoint. It now includes a Download passenger list (CSV) action, uses the protected API client, and surfaces download errors in the page.

## Verification

- Backend `flight-manifest.e2e-spec.ts`: 19 tests passed, including role/airline scoping, manifest details, seat counts, privacy exclusions, and CSV contents/headers.
- Frontend dashboard suite: 56 tests passed, including the CSV action and filename.
- Frontend full suite: 81 files / 537 tests passed; lint passed; Webpack production build passed.
- Full backend suites on the same source passed: 116 unit suites / 1,381 tests and 35 e2e suites / 505 tests.

## Status

Implemented and verified.
