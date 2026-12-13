# ITN-25 testing report

Date: 2026-11-20. Branch: feature/ITN-25-itinerary-hotel-search. Scope: [issue #78](https://github.com/MoscowAbdelaal/WAYORA/issues/78), HTL-11 reuse and canonical ITN-09 city groups.

## Executed verification

| Check | Actual result | Status |
| --- | --- | --- |
| Focused ITN-25 unit and HTTP/database integration tests | 2 suites, 41 tests passed, 0 failed | PASS |
| Full Jest suite (includes the 41 ITN-25 cases) | 82 suites, 1,034 tests passed, 0 failed | PASS |
| Backend build | nest build completed | PASS |
| Backend lint | 0 errors; one existing unused UserRole import warning in backend/src/modules/hotel-bookings/hotel-reservation.service.spec.ts:8 | PASS with existing warning |
| Git whitespace check | git diff --check completed | PASS |

Existing VM Modules/Mongoose warnings and expected failure-path logs in other suites did not fail tests. No unrelated lint fix was made.

## Acceptance coverage

Tests: backend/src/itineraries/itinerary-hotel-search.service.spec.ts (11 unit/module-composition cases) and itinerary-hotel-search.integration.spec.ts (30 HTTP/persistence/OpenAPI cases).

| Acceptance criterion | Implementation | Automated evidence | Expected / actual result | Status |
| --- | --- | --- | --- | --- |
| Select a valid itinerary city group | Current cityGroups first-day selector, owner detail with existing Public read fallback | matches the existing public hotel-search response; uses a later return visit separately | Valid owned group returns 200; canonical city passed through; later visits stay separate | PASS |
| Correct check-in/check-out dates | group.startDate and UTC calendar day after group.endDate | derives exclusive checkout across calendar boundaries (4 unit cases); first/second/third visit HTTP criteria | One-night, year-end, leap-day and ordinary month-end boundaries match exclusive stay dates | PASS |
| Guest/room counts | DTO inherits HTL-11 guests/rooms/page/limit validation | supports room/guest counts, pagination and valid empty results; unit delegation assertions | Counts forwarded unchanged; omitted rooms becomes 1; capacity/room count determine results | PASS |
| Existing availability rules | Calls HotelSearchService.search, which calls existing HotelRoomsService and HotelReservationGuard | exact response comparison with public /hotels/search; reuses Active/full-stay/blocked-night rules; real reservation guard for confirmed/active/expired holds | Identical results with identical inputs; inactive/blocked/uncovered/claimed rooms excluded; checkout-boundary block does not overlap | PASS |
| No inconsistent search algorithm | Adapter contains only access/group/date derivation and one delegation call | unit test asserts one HotelSearchService call and unchanged returned object; HTTP compares both route responses | Same HTL-11 response and algorithm; no itinerary inventory query or copy of availability logic | PASS |
| Reject invalid selections/counts | Strict inherited DTO rules and exact current first-day membership | 14 invalid-query cases; missing required fields; middle/foreign/empty/merged-group cases | 400 for malformed selectors/counts/overrides; 404 for unavailable current group | PASS |

Additional security/reference evidence: all four role types denied another user's Private group (404); guests/invalid sessions 401; forced-password 403; authenticated Public reader allowed; deactivated source author denied to Public reader; missing/inconsistent canonical references return explicit 400/503; past group check-in rejected by the existing hotel date rules. Unit tests prove persistence/reference errors are propagated without Public-access bypass.

A module-composition regression verifies that root and itinerary imports share one HotelsModule instance, avoiding duplicate reservation guards/controllers. Environment-driven registration retains the existing ConfigModule initialization order.

Read-only assertions compare itinerary and room documents before/after the search and confirm no reservation is created. Public response criteria expose only the existing hotel-search location/dates/counts. Hotel pricing and itinerary budget logic are unchanged.

## Isolation and commands

Unit tests stub only dependent service boundaries. Integration tests use a fresh generated MongoMemoryServer database with real itinerary/hotel/room/reservation schemas and real hotel search, full-stay availability and reservation guard logic. Session issuance and the current clock are stubbed. Minimal confirmed/pending reservation claim fixtures are inserted only into this isolated test database; actual payment/reservation creation is outside scope. No Atlas/development data, real user session or existing inventory is modified.

From backend, with an available MongoMemoryServer binary (the local run used a cached binary through process-local MONGOMS_SYSTEM_BINARY):

```powershell
npm.cmd test -- --runInBand --watch=false --runTestsByPath src/itineraries/itinerary-hotel-search.service.spec.ts src/itineraries/itinerary-hotel-search.integration.spec.ts --no-cache
npm.cmd test -- --runInBand --watch=false
npm.cmd run build
npm.cmd run lint
```

Use npm instead of npm.cmd outside Windows. The tests are discovered by the existing Jest test command; no new runner or dependency is required.

## Manual acceptance and submission

All [Swagger scenarios](itn25-swagger.md) remain **PENDING**. Real login-cookie behavior and live inventory availability have not been manually verified by this task. Test actual identities using /api/auth/me before cross-owner checks. Hotel results are not a booking guarantee or a hold.

API/reference/access contracts and selector behavior are documented in [integration guidance](../architecture/itinerary-hotel-search-integration.md). Changes remain unstaged, uncommitted and unpushed for manual acceptance. No PR or merge was created.

## Revalidation against current develop (2026-12-12)

The frontend implementation was cherry-picked onto a fresh requirement-focused branch based on current local `develop` and revalidated there:

| Check | Result | Status |
| --- | --- | --- |
| Frontend lint | Passed | PASS |
| Full frontend suite | 73 files, 476 tests passed | PASS |
| Webpack production build | Completed | PASS |
| Focused backend adapter and integration suites | 2 suites, 41 tests passed | PASS |
| Backend lint/build and full unit/e2e suites | Passed against the same unchanged backend source: 1,371 unit and 502 e2e tests | PASS |

Live Swagger acceptance remains pending. In particular, actual cookie behavior and live inventory availability have not been verified in a running app. The automation provides isolated database integration evidence; do not report those manual scenarios as completed.
