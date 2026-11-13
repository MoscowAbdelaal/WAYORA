# ITN-08 Swagger acceptance

Restart the backend, open http://localhost:4000/api/docs (adjust to its configured port), and log in through POST /api/auth/login. Use the same browser host so the access cookie is sent. Use disposable test data.

1. Create an itinerary starting 2028-02-28 with countries EG and AE. Add four days with cityIds cairo, dubai, cairo, dubai and different notes. Save their stable _ids as A, B, C, D. Initial day numbers are 1–4; dates Feb 28, Feb 29, Mar 1, Mar 2.
2. PATCH /api/itineraries/{id}/days/reorder with `{ "dayId": "A's _id", "position": 4 }`. Expect 200 with B,C,D,A in that order. Numbers and dates still follow positions 1–4. Original IDs, city and notes follow each moved day.
3. Move the current middle day to position 1, then the current last day to position 2. GET the itinerary and verify the persisted order matches each request. Moving a day to its current position returns 200 without changing data.
4. On fresh order A,B,C,D, move B to position 4. Expect A,C,D,B and two groups: cairo for positions 1–2, dubai for positions 3–4. Non-consecutive visits remain separate groups when separated by another city. Verify canonical display names and ordered dayIds in cityGroups.
5. Change startDate to 2026-12-31 and GET details. Expect Dec 31, Jan 1, Jan 2, Jan 3 in the current order, with updated group date ranges.
6. Try position 0, -1, 5 for a four-day itinerary, 1.5, "2", null or true: 400, unchanged stored order. Omit fields or add ownerId: 400. A well-formed day ID from another itinerary: 404. Malformed dayId: 400. Malformed/missing itinerary ID: 404.
7. Log in as another account and attempt the reorder: 404, including an Administrator. Log out and retry: 401. Log back in as owner and verify the day order/content is unchanged by rejected requests.

A successful reorder does not prove budget consistency: budget/group subtotals remain pending ITN-14. Automated tests cover concurrency and the 60-day boundary using isolated data. Share these manual results before requesting a commit; no commit, push or PR creation is authorized by this checklist.
