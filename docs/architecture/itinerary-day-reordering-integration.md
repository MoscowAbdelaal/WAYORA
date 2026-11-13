# Day reordering (ITN-08)

`PATCH /api/itineraries/:id/days/reorder` is owner-only and accepts JSON `{ "dayId": "<stable day _id>", "position": 2 }`. Position is one-based in the final sequence, a JSON integer from 1 through the current day count (maximum 60). Numeric strings, booleans, null, fractions, missing/unknown body fields and out-of-range positions return 400. A malformed day identifier is a DTO error (400); a valid ID absent from this itinerary returns 404. Missing/malformed/non-owned itinerary IDs return 404. Missing or invalid authentication returns 401. No role, including Administrator, bypasses ownership.

Success returns 200 with the enriched itinerary. Moving to the current position is a no-op and leaves timestamps unchanged. An empty itinerary has no movable day. The literal reorder route is registered before the dynamic day-edit route so it is not interpreted as a day ID.

## Atomicity and content preservation

The service reads the owned day sequence, computes the requested sequence of stable IDs, then performs a single owner-filtered MongoDB pipeline update. Its comparison condition requires the current stored ID sequence to match the one read. Concurrent append/delete/reorder causes 409 rather than overwriting another sequence. A retry must reload current data. Concurrent notes/city/content edits do not invalidate the sequence: the pipeline selects current stored day objects by ID, preserving their latest content and any nested fields. No snapshot of day content is blindly saved.

The existing shared writeDays pipeline refreshes numberOfDays and cityIds atomically. deriveItineraryDays continues to calculate one-based numbers and UTC dates from the current startDate. All survivor IDs, notes and day content remain attached to the same stable day; changing position never changes a reference's identity.

## City groups and budgets

groupConsecutiveItineraryDays derives city groups from the current order on reads; no duplicate group records are persisted. Consecutive identical canonical city IDs merge, while a later return to that city remains a separate visit. Each cityGroups item contains cityId, the canonical city display record, ordered dayIds, startDayNumber, endDayNumber, numberOfDays, startDate and endDate. Personal list/detail and day-mutation responses derive the groups using the same helper, so later city/start-date edits are reflected. Existing public read projections remain unchanged; extending public day detail remains separate work.

There is no itinerary budget, activity-cost or transport-cost implementation in this base. ITN-14 (#65) must define and integrate its amount/currency/aggregation rules before budget consistency can be implemented or tested. This change invents no budget model, currency conversion, zero total or group subtotal. Reordering retains day IDs and all current stored content, but that does not prove future order-sensitive transport/group budget calculations remain correct. ITN-14 and related ITN-09 subtotals need real integration tests when available. The combined budget criterion is therefore PARTIAL and ITN-08 must not be claimed fully complete.

## Verification

The local installed Jest 25.1.0 / ts-jest 25.5.1 do not match the manifest (Jest 30 / ts-jest 29). No dependency versions were changed for this task. A standalone Node test runner suite exercises the compiled production controllers/guards/validation/service/schema with isolated MongoDB; only session identities are stubbed. It is intentionally named .node-test.cjs and is run separately from Jest discovery; existing CI Jest commands will not automatically execute it until the agreed test-runner workflow is integrated.

From backend:

```powershell
npm run build
$env:MONGOMS_SYSTEM_BINARY = (Resolve-Path './node_modules/.cache/mongodb-memory-server/mongod-x64-win32-8.2.6.exe').Path
node --test test/itinerary-reordering.node-test.cjs
npm run lint
```

The binary path is specific to this Windows workspace; other environments can use a compatible MongoMemoryServer binary/download. Tests use a fresh generated local URI, never Atlas or an existing development database. See docs/testing/itn08-testing-report.md and docs/testing/itn08-swagger.md.
