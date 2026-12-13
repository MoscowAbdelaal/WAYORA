# ITN-14 day budgets and source-currency calculations

BudgetEntriesService manages entries embedded under Itinerary.days[].budgetEntries. BudgetCalculatorService is exported for reuse and derives totals from a single current itinerary snapshot. No totals, mirrored activity costs or mirrored transport costs are persisted. No FX API or PLATFORM_CURRENCY is used.

## API

| Method and path | Result |
| --- | --- |
| POST /api/itineraries/:id/days/:dayId/budgets | 201, created budget entry |
| GET /api/itineraries/:id/days/:dayId/budgets | 200, {items:[entries]}, including an empty list |
| PATCH /api/budgets/:id | 200, edited entry |
| DELETE /api/budgets/:id | 200, {deleted:true} |
| GET /api/itineraries/:id/budget-summary | 200, current category/day/itinerary totals by source currency |

The owner-facing `/itineraries/:id` editor supports adding, editing and removing manual day entries. Editing replaces category, amount and currency through the existing `PATCH /api/budgets/:id` endpoint; the editor reloads the itinerary and derived totals after a successful write. A failed or stale update keeps the editor values available for retry.

Create requires category, amount and currency. Categories are exactly Food, Accommodation, In-city Transport and Activities. Amounts are finite non-negative JSON numbers with at most two decimal places and maximum 999999999.99, consistent with existing itinerary cost rules. Strings, booleans and null are rejected. Zero is valid. Persist original Decimal128 amounts and the selected currency code, normalized to trimmed uppercase and validated against seeded Countries.csv currency values. Currency selection is independent of day city and PAY-04 transaction currency.

PATCH accepts a nonempty subset of the three fields, with the same validation. It cannot reassign a budget to another day or change ownership. Unknown fields are rejected. A selected day must belong to the specified owned itinerary. Legacy itineraries missing days behave as empty, not as a server error.

All routes use the existing access-cookie authentication/authorization decorators and owner-filtered persistence. No Administrator or Public-visibility ownership bypass exists. Missing/invalid authentication returns 401; forced-password sessions 403; missing/malformed/non-owned itinerary/day/budget IDs 404; invalid fields/category/currency/amount 400; concurrent deletion or stale edit 409; unavailable persistence/reference data or inconsistent stored calculation sources 503. Budget summaries are owner-only; public budget/FX presentation is not added in this issue.

## Calculation contract

Each summary contains status (complete/incomplete), byCurrency, unresolvedCosts and ordered days. Each day exposes stable dayId, current derived dayNumber/date and the same totals/status fields. Each byCurrency item contains currency, categories (all four keys), intercityTransport and total. All calculated amounts are exact decimal strings with two places, for example "0.30". Decimal source strings are converted to BigInt hundredths for addition; binary floating-point arithmetic is never used for sums. This also avoids precision loss when many entries exceed the safe range of a numeric aggregate.

Sources are read exactly once:

1. Manual budget entries contribute to their selected category and currency.
2. ITN-10 activity.cost contributes to Activities in activity.costCurrency when an amount exists.
3. ITN-16 transportCosts contribute to a separate intercityTransport bucket for their assigned day and original currency. They are not also added to In-city Transport or Activities.

The itinerary total for a currency is its four categories plus intercityTransport. Days partition those sources by stable day ID. Manual Activities entries represent additional independent expenses: clients must not re-enter an existing activity amount as a second manual expense. The backend does not manufacture mirrored entries. Two independently created records represent two expenses; equal labels/amounts are not silently deduplicated.

Different currencies are never added together. Empty inputs return empty byCurrency arrays and valid day records; an explicit zero entry produces a 0.00 bucket. Optional unpriced activities contribute no amount. Repeated reads do not accumulate totals. ITN-18 must consume the original source currencies/amounts to provide preferred-currency conversion later.

ITN-18 integration (2026-11-18): GET /api/itineraries/:id/budget-summary/converted adds a conversion object using the owner's current profile preference and dated database-cached FXRatesAPI quotes. This source-currency endpoint and stored originals remain unchanged. See itinerary-budget-conversion-integration.md for cache/fallback, exact rounding, reproducibility and unresolved legacy-cost behavior.

## Activity currencies and legacy data

The user explicitly approved adding costCurrency. New/edited priced activities, including zero-cost activities, require a seeded costCurrency. Unpriced activities may omit both. A currency without a cost is rejected; clearing cost sets costCurrency to null as well. Updates compare the old cost/currency pair atomically, preventing a concurrent clear from leaving a currency-only activity.

Legacy activity amounts without costCurrency are not modified, converted, assigned a city/platform/user currency, or silently counted as zero. The summary reports each as {source:"activity",id,dayId,amount,reason:"missing-currency"} and status incomplete. byCurrency then means known-currency subtotals only. The owner can repair an activity through PATCH /api/activities/:id with its original costCurrency. Even unrelated edits to such a priced activity require its missing currency. No bulk migration or deletion of existing user data is performed.

## Recalculation, concurrency and groups

Entry/activity/transport edits and deletion are reflected by the next summary read. Budget writes update only the target day's current budget array, preserving other days/activities and concurrent appends. Partial edits compare the original entry to reject stale overwrites. Create rechecks day existence in the write filter. Deleting a day atomically removes embedded budgets and activities along with the existing transport-reference cleanup; no orphan budget collection is created. Reorder retains stable IDs and source expenses; start-date edits change derived dates only.

ItineraryCityGroupingService uses the same calculator for each consecutive group's member day IDs. Groups expose budgetSubtotals with source-currency category/transport/total breakdowns, budgetStatus complete/incomplete and unresolvedCosts. The old single budgetSubtotal remains null and deprecated: it cannot safely represent multiple currencies. Group data/totals remain derived rather than duplicated. City reassignment/reorder can merge/split groups without changing itinerary monetary totals.

## Verification

The new Jest files are discovered by the existing .spec.ts pattern and run in the existing npm test CI step; no new runner or dependency is required. The full suite and standalone regressions use fresh generated local MongoDB databases. Sessions are stubbed in HTTP fixtures, so login issuance is not claimed tested. Existing user/Atlas data is never accessed or deleted.

From backend:

```powershell
npm run build
npm run lint
# Optional local cached binary override, if a download is unavailable:
# $env:MONGOMS_SYSTEM_BINARY = '<absolute path to a compatible mongod executable>'
npm test -- --runInBand --watch=false
node --test test/transport-costs.node-test.cjs test/itinerary-activity-images.node-test.cjs test/itinerary-activities.node-test.cjs test/itinerary-city-grouping.node-test.cjs test/itinerary-reordering.node-test.cjs
```

See the testing report for automated results and the user's completed manual Swagger acceptance, and the Swagger checklist for reusable scenarios. Historical ITN-07/08/09 reports describe the earlier pending budget dependency; current integration adds source-currency calculations, while ITN-18 conversion remains separate.

## ITN-27 booking integration (2026-11-20)

Eligible owned Confirmed/Completed booking references are resolved on read, not copied into manual expenses. Hotel totals contribute to Accommodation; flight totals to intercityTransport. Full original minor-unit totals are converted exactly to decimal source-currency values and charged once to the selected day per itinerary. Pending/Expired/Cancelled bookings do not contribute; refund accounting is separate. These costs feed day/itinerary/group summaries and preferred-currency budget display without modifying booking prices. Public responses omit references; clones do not copy them. See [booking link integration](itinerary-booking-links-integration.md).
