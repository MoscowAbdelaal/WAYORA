# ITN-18 manual Swagger scenarios

Manual results marked PASS were completed on November 18, 2026 and reported by the user. All other scenarios remain pending manual execution. When started with PORT=4000, Swagger is http://localhost:4000/api/docs and API base URL is http://localhost:4000/api. Restart the backend for this branch. Configure the real provider API key in ignored backend/.env before the first foreign conversion. Never paste the key into a report or commit it.

Authenticate through POST /api/auth/login, then GET /api/auth/me to confirm the intended owner. Use a disposable owned itinerary with valid days. Profile endpoints are GET/PATCH /api/users/me; preferredCurrency must be seeded (for example EGP/GBP/USD if present). Currency selection comes from the profile, not a query parameter or Authorization header.

| # | Setup/action | Expected result | Manual status |
| --- | --- | --- | --- |
| 0 | GET /api/itineraries/{id}/budget-summary | Original ITN-14 source-currency budget summary is returned | PASS - user-reported 2026-11-18 |
| 1 | PATCH /api/users/me with {"preferredCurrency":"EGP"}; create a GBP Food day budget using ITN-14 | Profile update and budget creation succeed | PENDING |
| 2 | GET /api/itineraries/{id}/budget-summary/converted with profile preference USD, no request body | Conversion into USD succeeds | PASS - user-reported 2026-11-18 |
| 3 | Verify arithmetic using the response's sourceBaseRate/targetBaseRate or numerator/denominator | Each day/source/category bucket rounds half-up to two places; day/category sums match conversion.total | PENDING |
| 4 | Repeat GET on the same day | Daily cached exchange rates are reused | PASS - user-reported 2026-11-18 |
| 5 | Change preferredCurrency to EGP, then repeat converted GET | Conversion uses the changed EGP preference | PASS - user-reported 2026-11-18 |
| 6 | Add/update/delete a budget/activity/transport entry and repeat converted GET | Current source summary and conversion refresh; no double-counting, no new daily rate request | PENDING |
| 7 | Use only EGP entries and set preferredCurrency EGP | 200; exact identity totals, rateDate null and identity appliedRates; no external quote needed | PENDING |
| 8 | Use an empty disposable itinerary | 200; conversion.total "0.00", empty converted days, no fictional rate date | PENDING |
| 9 | Try PATCH profile with unsupported currency XYZ | HTTP 400; original profile preference is preserved | PASS - user-reported 2026-11-18 |
| 10 | Access another owner's itinerary as a confirmed second account | 404 before fetching rates; original budgets remain unchanged. No cookie gives 401 | PENDING |
| 11 | If an existing legacy activity amount lacks currency, read converted summary | Incomplete status and explicit unresolvedCosts; no guessed currency or silent conversion of that expense | PENDING |
| 12 | Compare source summary, original budget records and existing flight/hotel price responses before/after | Source values and booking prices/currencies remain unchanged | PENDING |

### Outage, next-day and concurrency verification

**Automated integration verification: PASS. Manual outage/fallback, next-day and concurrency verification: PENDING.** These are covered automatically with injected dates, mocked FX responses and isolated databases. The failure/fallback test verifies a 500.00 converted total, original rateDate and no repeated provider request after the failed daily refresh. Preservation of every metadata field is not explicitly asserted. For optional manual reproduction, use a dedicated disposable environment with a valid older cache and a controlled provider failure on a new UTC refresh day. Expect 200 using the newest complete older snapshot, its original rateDate, stale true and a fallbackReason. With no complete cache expect 503; repeated requests must not retry the API that day.

Simply disconnecting the API after today's ready snapshot already exists tests cache reuse, not a new failed refresh. Do not delete shared cache records, change production clocks, modify existing user data or trigger extra refreshes to force a test. A failed attempt consumes that UTC day's refresh allowance; retry is next day. No reset endpoint is provided.

Record your observed results before authorizing a commit. No commit, merge or PR is required to run these Swagger checks. Later PR submission will use the develop template and request MoscowAbdelaal only after authorization.
