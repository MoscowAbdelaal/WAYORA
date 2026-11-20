# ITN-18 testing report

Date: 2026-11-18. Branch: feature/ITN-18-itinerary-budget-currency-conversion. Scope: issue [#75](https://github.com/MoscowAbdelaal/WAYORA/issues/75), develop Markdown architecture/contracts, and seeded Countries.csv currencies. NEW-04 workbook verification is not claimed and was removed as a blocker at the user's direction.

## Executed automated verification

- Full Jest suite: **70 suites passed, 899 tests passed, 0 failed**.
- Final focused ITN-18 rerun: **2 suites passed, 33 tests passed, 0 failed** (2 arithmetic unit cases and 31 HTTP/cache/persistence/OpenAPI cases).
- Backend build: PASS.
- Backend lint: PASS, no errors/warnings reported.
- Git whitespace/diff checks: PASS.

Existing VM Modules/Mongoose warnings and logs deliberately triggered by failure-path regressions appeared during the full run; they did not fail tests. Test dates and provider HTTP responses are injected. MongoDB instances are newly generated local databases; no development/Atlas records were modified. A cached MongoDB binary was used locally to avoid another download. Automated provider API calls are mocked; the user-reported live Swagger checks are recorded separately below.

| Acceptance criterion / test | Expected | Actual automated result | Status |
| --- | --- | --- | --- |
| Convert into user's preference | Read current profile currency, preserve source values | GBP 10 converts to EGP 625 using the fixture's quotes; source records unchanged; changed preference reuses cache | PASS |
| Applicable cached rate | Use exact source/target ratio from one snapshot | Returned base quotes and numerator/denominator reproduce conversion; no mixed snapshots | PASS |
| Identify rate date | Return provider date independently from fetch date | rateDate and snapshotId asserted, including provider quotes older than refresh day; providerDate/fetchedAt preservation is not explicitly asserted | PASS |
| Same-day cache reuse | At most one API attempt across requests/instances | Repeated/profile-change/recreated-service/concurrent-instance requests make one provider call; exactly one reports freshly fetched data | PASS |
| Daily refresh | Permit one new attempt on next UTC day | Two simulated days produce two snapshots and two calls | PASS |
| API failure fallback | Use newest complete cache; no repeated same-day retries | Older complete snapshot used with stale/fallback metadata; failed attempt stored once | PASS |
| No cache/missing rate | Clear unavailable error, no fabricated quote | 503 without complete rates; newer incomplete snapshots fall back to older complete data | PASS |
| Invalid provider payload | Reject malformed/negative/zero quotes and invalid/future dates or base errors | Invalid snapshots fail safely rather than returning invented conversion | PASS |
| Supported currencies only | Validate preference and every source against seeded currencies | Unsupported/missing profile and unsupported source return 400 before external calls | PASS |
| Exact arithmetic and rounding | No floating-point sums; categories/day/itinerary reconcile | Scientific notation, half-up cent boundary and aggregates beyond safe integer range checked | PASS |
| Empty/identity/legacy data | No fictional date or guessed missing currency | Empty/identity paths avoid API; currency-less legacy amounts remain unresolved/incomplete | PASS |
| Ownership/authentication | Non-owner denied before provider access | All four roles receive 404; absent/invalid cookies 401, forced-password 403 | PASS |
| Booking prices unaffected | No booking-price conversion or writes | Dedicated test verifies an isolated booking sentinel unchanged; original itinerary/profile unchanged; full existing regression suite passes | PASS |
| API documentation | Converted response and route generated | OpenAPI route and ConvertedBudgetSummaryDto assertions pass | PASS |

Booking coverage combines the sentinel assertion, unchanged booking/platform-currency implementation and the full regression suite; no live booking workflow was manually exercised by this task. Tests stub session identity, so actual login issuance is not retested here. No dependencies, manifests or lockfiles were changed.

## Manual acceptance and PR status

Manual Swagger results completed on **November 18, 2026**, as reported by the user:

| Test case | Expected result | Actual result (user-reported) | Status |
| --- | --- | --- | --- |
| Original ITN-14 budget summary | Source-currency summary remains available | Original budget summary retrieved successfully | PASS |
| Conversion into USD | Convert into the profile's USD preference | USD conversion succeeded | PASS |
| Same-day cache reuse | Repeated conversion reuses daily cached rates | Same-day cache reuse confirmed | PASS |
| Profile currency changed to EGP and conversion | Use the changed profile preference | EGP conversion succeeded after the preference change | PASS |
| Unsupported currency XYZ | Reject with HTTP 400 and preserve the existing profile preference | HTTP 400 returned; original preference preserved | PASS |

**FXRatesAPI failure and cached-rate fallback: automated integration verification PASS; manual verification PENDING.** The test `falls back to the newest complete cached rates on API failure and does not retry that day` verifies provider rejection, selection of the newer complete cached snapshot, original rateDate, a 500.00 fallback total, a failed daily attempt and one provider call across repeated requests. Additional integration tests cover missing cache and incomplete newer snapshots. These tests use mocked responses and isolated MongoDB data; no manual outage is claimed.

All other unexecuted [Swagger scenarios](itn18-swagger.md) remain **PENDING**, including explicit rounding arithmetic, source-entry mutations, identity/empty/legacy cases, authorization and booking-price comparisons. Automated metadata coverage does not explicitly assert preservation of every cached field. The user requires a separate authorization before commit/submission.

The develop PR template at .github/pull_request_template.md has been inspected. When authorized, the PR must target develop, reference #75, include automated and actual manual evidence, and request MoscowAbdelaal as reviewer. Frontend checks and unexecuted manual checks must not be marked passed. No stage, commit, push, PR, reviewer request or merge was performed.

Reproduction commands and rounding/cache boundaries are documented in [integration guidance](../architecture/itinerary-budget-conversion-integration.md).
