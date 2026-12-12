# ITN-26 testing report

Date: 2026-11-20. Branch: feature/ITN-26-itinerary-flight-search. Scope: [issue #79](https://github.com/MoscowAbdelaal/WAYORA/issues/79), exact canonical airport mapping and reuse of FLT-11/12.

## Executed verification

| Check | Actual result | Status |
| --- | --- | --- |
| Final focused ITN-26 rerun | 2 suites, 49 tests passed, 0 failed | PASS |
| Full Jest suite, including ITN-26 | 89 suites, 1,097 tests passed, 0 failed | PASS |
| Backend build | nest build completed successfully | PASS |
| Backend lint | 0 errors; one existing unused UserRole import warning in backend/src/modules/hotel-bookings/hotel-reservation.service.spec.ts:8 | PASS with existing warning |
| Git whitespace check | git diff --check passed | PASS |

ITN-26 adds 14 unit/module-composition cases in itinerary-flight-search.service.spec.ts and 35 HTTP/persistence/OpenAPI cases in itinerary-flight-search.integration.spec.ts, all included in the passing full suite. The final focused rerun passed all 49 cases, including the shared-flight-module composition regression. Existing VM Modules/Mongoose warnings and deliberate failure-path logs in other tests did not fail the run.

## Acceptance criteria mapping

| Acceptance criterion | Implementation | Automated evidence | Expected / actual result | Status |
| --- | --- | --- | --- | --- |
| Initiate search from itinerary | Authenticated GET /api/itineraries/:id/flights; owner/Public access reuse | searches all exact canonical-city airports and equals direct flight search | 200 with per-airport results; no itinerary/flight price or inventory changes | PASS |
| Destination set uses city_id relationship | Exact airports.find({city_id:firstDay.city.city_id}), sorted IATA codes | unit mapping assertion; two real matching airports and an unrelated same-name city/airport decoy | CAI and SPX selected; decoy excluded; no display-name matching | PASS |
| Outbound date defaults correctly | Itinerary start date, optional shared date override | unit defaults and HTTP response/direct-search comparison | 2030-12-05 matches itinerary start; optional override preserved | PASS |
| Round-trip return defaults correctly | Final derived itinerary day date, not exclusive checkout | year-boundary unit default; three-day and one-day HTTP cases | 2030-12-07 for Dec 5–7, same date for a one-day trip; not the following day | PASS |
| One-way and round-trip supported | Delegates FlightSearchService.find with shared tripType | per-destination direct one-way and round-trip equivalence | Same raw response; an airport without compatible return has empty paired lists | PASS |
| Existing search/availability rules reused | One shared-service call per eligible destination, no adapter inventory algorithm | status/airline/seats/holds/cabin-price/filter tests; direct response equality; module composition | Cancelled/inactive/sold-out/held inventory excluded; shared filtering/pagination/pairing retained; configured flight module/provider identity preserved | PASS |
| Invalid origin/itinerary handled | Existing origin validator and itinerary access, strict inherited DTO | unknown/malformed origin, missing criteria, empty/missing itinerary, all-role Private denials, privacy revocation/authentication cases | 400 validation or empty itinerary; 404 inaccessible/missing; 401 guest/invalid cookie; 403 forced password | PASS |

Additional tests cover unsupported/no-airport cities (including same-name decoys), identical origin/destination exclusion, explicit date overrides, one-way return-field rejection on searchable destinations, past/invalid dates, refinements, destination override rejection, malformed/inconsistent references and OpenAPI schemas. Unsupported destinations return clear 200 status/reason/results:[] without guessing airports; no flight inventory or cross-field flight search is executed for such destinations.

## Isolation and dependency restoration

Unit tests stub service boundaries. HTTP tests run real itinerary access, canonical airport reference validation, flight-search aggregation, seat availability and round-trip pairing against a fresh generated MongoMemoryServer database. Session issuance, platform-currency lookup and current time are stubbed; real login/payment/booking creation is not retested. Fixture prices remain in EGP platform minor units and no currency conversion is introduced. Development/Atlas records and original user files are not test data.

The initial build found an existing missing installed dependency: package.json and package-lock.json already require Stripe 23.2.0, but node_modules/stripe was absent. An offline npm restoration attempt could not resolve cache metadata. The exact Stripe 23.2.0 archive identified by the lockfile was then downloaded, verified against its SHA-512 integrity and restored only into the missing node_modules/stripe directory. No manifest, lockfile, dependency version or payment implementation changed. Build and the full Jest suite passed afterward.

## Reproduction

From backend, with a usable MongoMemoryServer binary (the local run used the existing cached binary via process-local MONGOMS_SYSTEM_BINARY):

```powershell
npm.cmd test -- --runInBand --watch=false --runTestsByPath src/itineraries/itinerary-flight-search.service.spec.ts src/itineraries/itinerary-flight-search.integration.spec.ts --no-cache
npm.cmd test -- --runInBand --watch=false
npm.cmd run build
npm.cmd run lint
```

Use npm instead of npm.cmd on other systems. The added tests are discovered by the existing Jest CI command.

## Manual acceptance and submission

All [Swagger scenarios](itn26-swagger.md) remain **PENDING**. No actual login session, live flight inventory or user-performed manual acceptance is claimed. Responses are search results, not seat holds. Multi-airport results preserve separate pagination/compatibility; no merged ranking or open-jaw itinerary is added.

See [integration guidance](../architecture/itinerary-flight-search-integration.md) for response contracts and module sharing. Changes remain unstaged, uncommitted and unpushed. No branch switch, PR or merge was performed.

## Configuration and Swagger follow-up verification (2026-11-20)

The previously listed 49-case focused run and 1,097-test full run are historical evidence before this follow-up fix. A confirmed edge case accepted one-way returnDate/returnPage/returnLimit when no eligible destination existed, bypassing the shared search validator. The existing rule was extracted into oneWayReturnParameterErrors and reused by both direct flight search and the itinerary adapter, before unsupported-destination returns. Twelve unit/HTTP cases cover all three fields with no airports and with only the origin airport. No availability or pricing algorithm changed.

Current verification: **132 tests across 6 suites passed**, including **61 ITN-26 cases**, 10 platform-currency cases and 61 existing direct-search/round-trip/refinement cases. Backend build passed; lint passed with the same existing unused-import warning. The full application suite was not rerun during this follow-up.

A live public flight search on port 4000 returned 200 with an empty result, without the missing-platform-currency error. USD occurs in official Countries.csv and the process started after the environment-file edit. A separate read-only database probe did not complete, and no assertion is made that every stored fare matches USD. Existing stored transaction currencies must match the configured platform currency; no automatic currency conversion or migration was performed.

The original missing-currency 503 was reproduced in an isolated service instance with blank configuration, without changing the running application environment. Live OpenAPI marks departureDate and returnDate optional. Restart the backend before manual checks of the newly fixed one-way edge case. Manual itinerary search acceptance remains pending. No secrets, environment-file contents, connection strings or database records were exposed or modified.

## Revalidation on current local develop (2026-12-12)

ITN-26 was applied to a clean branch based on current local `develop`. Its overlap with ITN-25 was resolved by keeping both itinerary search panels and both API calls/tests in the editor and client.

| Check | Result | Status |
| --- | --- | --- |
| Frontend lint | Passed | PASS |
| Full frontend suite | 74 files, 481 tests passed after fixing the hotel retry test to scope the stay-panel alert | PASS |
| Webpack production build | Completed | PASS |
| Focused backend adapter and integration tests | 2 suites, 61 tests passed | PASS |
| Backend lint/build and full unit/e2e suites | Passed against the same unchanged backend source: 1,371 unit and 502 e2e tests | PASS |

Live Swagger scenarios remain pending. Actual login-cookie behavior and live flight inventory have not been verified in a running browser session. Do not treat these manual scenarios as completed based on isolated automated coverage.
