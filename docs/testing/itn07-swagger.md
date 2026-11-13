# ITN-07 manual Swagger acceptance

Restart the backend and open http://localhost:4000/api/docs (use the configured port). Login using a test account. Use a fresh test itinerary; do not delete days from real user trips.

1. Create a Private itinerary with title "ITN-07 acceptance", countries ["EG", "AE"], startDate "2028-02-28". Add three days using cairo, dubai, cairo, each with distinct notes. Save the itinerary ID and each stable day _id.
2. Call DELETE /api/itineraries/{id}/days/{middleDayId} with `{ "confirm": false }` or `{}`. Expect 400. GET details and verify all three days remain unchanged.
3. Repeat with `{ "confirm": true }`. Expect 200. The first and third original IDs survive, with their original notes. Expect day numbers [1,2], dates ["2028-02-28","2028-02-29"], numberOfDays 2, and cityIds ["cairo"].
4. Repeat the same deletion: 404. Try a day ID from another itinerary or an invalid identifier: 404. The remaining days must not change.
5. Change the start date to "2026-12-31", GET details, and expect ["2026-12-31","2027-01-01"]. Delete the first day with confirmation; the survivor keeps its ID/notes and becomes day 1 dated "2026-12-31".
6. Delete the last day with confirmation: 200, empty days/cityIds/cities, numberOfDays 0. Add a new day: number 1 with the original/current start date.
7. As another account, try deleting a day from the first account's disposable itinerary: 404. Administrators also have no bypass. Log out and try again: 401. Log back into the owner and verify no unauthorized changes occurred.
8. Try `{ "confirm": "true" }`, `{ "confirm": 1 }`, or `{ "confirm": null }`: 400. Unknown fields such as ownerId must also be rejected.

Concurrent deletion is covered by isolated MongoDB tests: one successful deletion, one 404/409, with no extra day removed. Budget totals cannot be manually verified because ITN-14 has no implementation yet. Record that criterion as pending, not PASS. No commit or push is authorized by this checklist.
