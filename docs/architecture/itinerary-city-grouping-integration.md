# ITN-09 city grouping

`ItineraryCityGroupingService.summarize(startDate, days)` reuses the ITN-08 consecutive-group algorithm and is exported by ItinerariesModule. Itinerary reads and day-mutation responses use this service, then resolve display names from canonical shared City records. Only stable city_id values are compared. Different IDs with the same name remain distinct; a later return to the same city starts a separate visit.

Personal GET /api/itineraries, GET /api/itineraries/:id, and add/edit/delete/reorder day responses contain cityGroups. No new endpoint or persisted grouping model is necessary. Existing public endpoints retain their summary projection without private day data. Creation and itinerary-level edits retain existing response contracts; read detail after editing startDate to obtain updated group dates.

Each group contains cityId, city (canonical city_id/name/country_code), ordered stable dayIds, one-based startDayNumber/endDayNumber, numberOfDays, UTC-calendar startDate/endDate, budgetSubtotal: null and budgetStatus: "pending-itn14". Empty itineraries return cityGroups: []. Derivation is linear, bounded by 60 days, and never persists duplicate groups. Add/delete/reorder/city changes rebuild groups from the returned current days; later start-date changes are reflected on reads.

Creation requires a nonempty canonical city ID; creation and city edits validate seeded City/Country relationships. Schema validation requires cityId. The grouping service rejects missing/blank legacy city values rather than manufacturing a valid group. Unresolved display references fail closed in the existing reference resolver. Owner-filtered list/detail, resource policy and atomic day writes remain in force, with no role bypass.

## Budget acceptance pending ITN-14

This branch has no itinerary day-budget model, budget calculator, amount/currency contract or activity/transport cost integration. Booking payments and platform currencies are not itinerary budgets. No separate budget model or arithmetic is introduced. Null means unavailable, never a calculated zero.

ITN-14 must provide authoritative per-day amounts, currency/rounding/conversion rules and related cost allocation. Integrate totals by stable day ID into this service and aggregate only group member days according to those rules. Budget edits and day changes must recompute relevant totals. Add tests before/after reassignment, append, delete and reorder, including currencies and missing amounts. Until then the subtotal acceptance criterion and full ITN-09 Definition of Done remain pending.

## Verification

From backend:

```powershell
npm run build
$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path './node_modules/.cache/mongodb-memory-server/mongod-x64-win32-8.2.6.exe').Path
node --test test/itinerary-city-grouping.node-test.cjs test/itinerary-reordering.node-test.cjs
npm run lint
```

The cached binary path is local to this Windows workspace; other machines can use a compatible binary/download. Each suite uses a fresh temporary MongoDB, never Atlas/development data. Real compiled controllers, DTOs, guards, services and persistence run; session identity is stubbed, so login issuance is not tested. Installed Jest 25.1.0 / ts-jest 25.5.1 differ from manifest versions (30 / 29). The attempted existing Jest day suite fails at TypeScript parsing with zero tests executed. No dependencies/configuration were changed. These standalone suites require explicit invocation and are not discovered by existing Jest CI commands.
