# ITN-27 testing report

Date: 2026-11-20. Branch: feature/ITN-27-link-flight-hotel-bookings. Requirement: [issue #110](https://github.com/MoscowAbdelaal/WAYORA/issues/110).

## Executed checks

| Check | Actual result | Status |
| --- | --- | --- |
| Final focused ITN-27 rerun | 2 suites, 44 tests passed, 0 failed | PASS |
| Full Jest suite | 93 suites, 1,167 tests passed, 0 failed | PASS |
| ITN-27 tests included in that run | 12 unit cases + 32 HTTP/database/OpenAPI cases | PASS |
| Backend build | nest build completed successfully | PASS |
| Backend lint | oxlint completed without reported errors or warnings | PASS |
| Git whitespace checks | git diff --check passed | PASS |

An initial full run found a changed error order for a corrupt ITN-21 clone source: an invalid transport-day reference produced 503 during budget aggregation instead of the established 400. The existing clone transport validation was moved before aggregation; the final full run above passes the original regression. Existing VM Modules/Mongoose warnings and deliberate failure-path logs did not fail tests.

## Approved behavior

The user explicitly selected: Confirmed/Completed bookings only; one contribution per booking per itinerary; the full original total charged to the selected day; hotel under Accommodation and flight under intercityTransport. Pending/Expired/Cancelled bookings do not contribute, and refund accounting remains separate. There is no nightly/leg-by-leg allocation or inferred deduction of manual estimates.

## Acceptance mapping

Tests are in backend/src/itineraries/itinerary-bookings.service.spec.ts and itinerary-bookings.integration.spec.ts.

| Criterion | Implementation | Automated test/evidence | Expected / actual result | Status |
| --- | --- | --- | --- | --- |
| Link an eligible flight booking | Existing FlightBooking source, owner/status validation, reference-only day link | links an owned flight booking without copying or changing its source record | 201, correct itinerary/day reference; source record and record count unchanged | PASS |
| Link an eligible hotel booking | Existing HotelReservation source and same policy | links an owned hotel booking; accepts Completed hotel bookings | 201; full authoritative total referenced once | PASS |
| No links into another user's itinerary | Actor-bound itinerary query and independent booking ownership check | all four roles denied linking/listing/unlinking another user's itinerary; another-owner flight/hotel booking rejected | 404 without ownership bypass, including Public itineraries | PASS |
| Invalid itinerary/day/booking references rejected | DTO identifiers/types, target-day membership and conditional write | invalid body cases; nonexistent/foreign-day/wrong-type references; legacy missing days; day deleted after source validation | 400 malformed DTO; 404 unavailable references; 409 concurrent day deletion; no orphan link | PASS |
| Linked bookings contribute | Exact minor-to-decimal conversion and live source resolution into existing calculator | combines both types with activity/manual/transport sources, groups and FX; one-cent and maximum-safe-unit cases | Flight 125.50 + hotel 200.00 + manual/activity/transport 35.00 = 360.50 USD; correct per-day/group totals; 721.00 EUR converted display using mocked ratio 2 | PASS |
| Existing budget calculations stay consistent | Reused category/day/itinerary/group/FX paths; no mirrored entries/caches | repeated reads, source total changes, cancellation states, duplicate race, unlink, reorder/start-date edits/day deletion | No accumulated/double-linked cost; stable day allocation; totals derive from current eligible sources; no booking cancellation | PASS |
| Both types and ownership covered | Existing schemas and actual guards/HTTP requests in isolated database | both booking types, ineligible-state matrix, independent owner checks, guests/invalid/forced-password sessions | 401/403/404/409 as documented; full existing regression suite passes | PASS |

Additional checks prove Public details include only aggregate costs without booking IDs/passenger details, and clones contain no booking links or paid-booking cost copies. Corrupt orphan/currency/minor-unit references fail closed; owners can unlink a stale reference. Unsafe amounts and corrupt duplicate references are rejected. OpenAPI documents the actual link request and cookie authentication.

## Isolation and reproducibility

Tests create a fresh MongoMemoryServer database and register the existing itinerary, flight booking, hotel reservation and reference schemas. Booking fixtures are created with those schemas in that isolated database. Session issuance and FX quotes are mocked; payment processing, e-ticket issuance, booking confirmation and refund workflows are not claimed retested. No Atlas/development records, live payment calls or real bookings are modified.

From backend, with a usable MongoMemoryServer binary (the local run used its existing cached binary through process-local MONGOMS_SYSTEM_BINARY):

```powershell
npm.cmd test -- --runInBand --watch=false --runTestsByPath src/itineraries/itinerary-bookings.service.spec.ts src/itineraries/itinerary-bookings.integration.spec.ts --no-cache
npm.cmd test -- --runInBand --watch=false
npm.cmd run build
npm.cmd run lint
```

These tests are discovered by the existing Jest CI command. No dependencies, lockfiles, secrets or environment files changed.

## Manual acceptance and submission

All [Swagger scenarios](itn27-swagger.md) remain **PENDING**. Real authenticated booking/payment setup and manual acceptance are not inferred from automated fixture results. [Integration guidance](../architecture/itinerary-booking-links-integration.md) documents source eligibility, allocation, privacy, cancellation/refund boundaries and concurrent lifecycle behavior.

Implementation and automated verification are complete; the Definition of Done's submission step remains pending manual acceptance and explicit authorization to commit/push/create a PR. No stage, commit, push, PR or merge was performed.
