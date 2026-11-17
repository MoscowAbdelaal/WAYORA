# ITN-09 city grouping

`ItineraryCityGroupingService.summarize(startDate, days)` reuses the ITN-08 consecutive-group algorithm and is exported by ItinerariesModule. Itinerary reads and day-mutation responses use this service, then resolve display names from canonical shared City records. Only stable city_id values are compared. Different IDs with the same name remain distinct; a later return to the same city starts a separate visit.

Personal GET /api/itineraries, GET /api/itineraries/:id, and add/edit/delete/reorder day responses contain cityGroups. No new endpoint or persisted grouping model is necessary. Existing public endpoints retain their summary projection without private day data. Creation and itinerary-level edits retain existing response contracts; read detail after editing startDate to obtain updated group dates.

Each group contains cityId, city (canonical city_id/name/country_code), ordered stable dayIds, one-based startDayNumber/endDayNumber, numberOfDays and UTC-calendar startDate/endDate. ITN-14 now supplies exact per-currency budgetSubtotals, budgetStatus complete/incomplete and unresolvedCosts. The deprecated scalar budgetSubtotal remains null to avoid combining currencies. Empty itineraries return cityGroups: []. No duplicate groups or totals are persisted. Day/order/city/start-date changes rebuild groups; budget/activity/transport edits are reflected on the next read.

Creation requires a nonempty canonical city ID; creation and city edits validate seeded City/Country relationships. Schema validation requires cityId. The grouping service rejects missing/blank legacy city values rather than manufacturing a valid group. Unresolved display references fail closed in the existing reference resolver. Owner-filtered list/detail, resource policy and atomic day writes remain in force, with no role bypass.

## Budget integration (ITN-14, 2026-11-17)

The reusable BudgetCalculatorService now supplies member-day manual budgets, explicit-currency activity costs and assigned-day intercity transport exactly once. Each source currency has its own category breakdown, intercity transport amount and total, returned as exact two-decimal strings. Group subtotals select only the group's stable day IDs, so later visits to the same city remain separate. Booking payments and PLATFORM_CURRENCY are not used.

Legacy priced activities without costCurrency make the affected group incomplete and appear in unresolvedCosts; no currency is guessed. Known-currency amounts remain available but are not presented as complete totals. Unpriced activities do not contribute an amount. ITN-18 will add conversion; mixed currencies are never combined into one scalar. See itinerary-budget-integration.md and itn14-testing-report.md for calculation/lifecycle evidence. Historical ITN-09 test reports retain their original dated pending status; this integration supersedes the former runtime placeholder.

## Verification

From backend:

```powershell
npm run build
$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path './node_modules/.cache/mongodb-memory-server/mongod-x64-win32-8.2.6.exe').Path
node --test test/itinerary-city-grouping.node-test.cjs test/itinerary-reordering.node-test.cjs
npm run lint
```

The cached binary path is local to this Windows workspace; other machines can use a compatible binary/download. Each suite uses a fresh temporary MongoDB, never Atlas/development data. Real compiled controllers, DTOs, guards, services and persistence run; session identity is stubbed, so login issuance is not tested. Installed Jest 25.1.0 / ts-jest 25.5.1 differ from manifest versions (30 / 29). The attempted existing Jest day suite fails at TypeScript parsing with zero tests executed. No dependencies/configuration were changed. These standalone suites require explicit invocation and are not discovered by existing Jest CI commands.
