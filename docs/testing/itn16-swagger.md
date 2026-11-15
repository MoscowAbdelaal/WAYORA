# ITN-16 manual Swagger scenarios

Restart the backend to load this branch. With PORT=4000, base URL is http://localhost:4000/api and Swagger is http://localhost:4000/api/docs.

## Completed checks

User-reported results, recorded 2026-11-15:

| Check | Actual result | Status |
| --- | --- | --- |
| POST transport cost | 201 Created | PASS |
| GET transport costs | 200 OK | PASS |
| PATCH transport cost | 200 OK | PASS |
| DELETE transport cost | 200 OK | PASS |
| GET after deletion | 200 OK, empty items array | PASS |

Only those basic CRUD results are confirmed manually. Additional assertions and negative, ownership, currency and lifecycle scenarios below remain **PENDING** unless separately recorded. Automated coverage does not change their manual status. Full automated results and the separate pre-existing Jest configuration issue are documented in [the testing report](itn16-testing-report.md).

## Detailed checklist

1. Log in using POST /api/auth/login, then confirm the owner through GET /api/auth/me. Obtain a disposable owned itinerary with two days and save its itinerary/day IDs. Choose real seeded canonical city IDs and currency codes; Cairo/Alexandria examples require those records to exist.
2. POST /api/itineraries/{id}/transport-costs with:

```json
{
  "mode": "Train",
  "fromCityId": "cairo",
  "toCityId": "alexandria",
  "amount": 125.50,
  "currency": "EGP",
  "dayId": "<owned itinerary day _id>"
}
```

Expect 201 with a stable entry _id and original amount/currency. Save the entry ID. GET /api/itineraries/{id}/transport-costs and GET itinerary detail should expose matching entries. An empty itinerary transport list returns {"items":[]}.

3. PATCH /api/transport-costs/{entryId} with {"mode":"Bus","amount":75.25}. Expect 200, same ID, same city/day/currency fields. A supported currency such as GBP remains valid for Egyptian cities; changing cities must not silently convert or replace the amount/currency.
4. Try missing required create fields, blank mode, negative amount, amount "12.5" as a string, boolean amount, null, 0.001, an unsupported currency, or a city display name. Expect 400 and unchanged data. Zero amount should succeed. Empty PATCH returns 400.
5. Try unknown city IDs and a day from a different itinerary. Expect 400. The update route may reassign dayId to another day of the same itinerary only. Unknown/non-owned itinerary or entry IDs return 404.
6. Reorder the assigned day through ITN-08. Expect the transport entry's dayId, entry ID, amount and currency to remain unchanged. Delete that disposable day with {"confirm":true}; only costs associated with that day should disappear. Costs on surviving days must remain unchanged.
7. Log out and log in as a confirmed second user; check its distinct ID through /api/auth/me. Owner-only transport GET/POST/PATCH/DELETE must return 404 for the first user's itinerary/entry, including if visibility is Public. Verify original data remains unchanged as owner. No cookie returns 401.
8. DELETE /api/transport-costs/{entryId} for a remaining test entry. Expect 200 with {"deleted":true}; re-list should omit it, and another deletion returns 404.

Swagger authenticates via the access cookie; changing an Authorization header does not switch accounts. Do not mark totals, group subtotals or currency conversion PASS: those remain ITN-14/ITN-18 work. Use only disposable data for deletion checks.

Legacy-record handling is now covered by an automated regression: an itinerary without stored days returns HTTP 400 for a transport creation attempt, without changing stored data. Manual reproduction remains pending; do not remove fields from existing user data to reproduce it.
