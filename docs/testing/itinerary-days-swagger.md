# Swagger acceptance checks for itinerary days

Start the updated backend and open http://localhost:4001/api/docs (adjust the port if configured differently). Log in through POST /api/auth/login using your own credentials; Swagger must send the resulting access cookie. Keep the same browser host for login and subsequent calls. Use a fresh test itinerary and test accounts; do not modify real trip data.

1. Create an itinerary with POST /api/itineraries:
   ```json
   { "title": "Day API acceptance", "countries": ["EG", "AE"], "startDate": "2028-02-28" }
   ```
   Expect 201. Save its _id as itineraryId.
2. POST /api/itineraries/{itineraryId}/days with `{ "cityId": "cairo", "notes": "Museum visit" }`. Expect 201, numberOfDays 1, dayNumber 1, date 2028-02-28, and city name Cairo. Save days[0]._id as dayId.
3. Add another day with `{ "cityId": "dubai" }`. Expect 201, numberOfDays 2, sequential dayNumber 2, date 2028-02-29, notes empty, and city name Dubai. cairo and dubai are actual canonical IDs in the repository's seeded CSV, not display names.
4. PATCH /api/itineraries/{itineraryId}/days/{dayId} with `{ "cityId": "dubai", "notes": "Updated plan" }`. Expect 200, same day _id, number and date, updated city and notes. GET the itinerary and list your itineraries: both should show numberOfDays 2 and cityIds containing only dubai. Clear notes with `{ "notes": "" }`; expect 200.
5. PATCH /api/itineraries/{itineraryId} with `{ "startDate": "2026-12-31" }`, then GET its details. Expect dates 2026-12-31 and 2027-01-01, still day numbers 1 and 2 and unchanged day IDs/notes.
6. Try cityId Cairo, a nonexistent identifier, null or a number; try non-string/null notes; submit a date, dayNumber or ownerId. Expect 400 with no day changes. PATCH a day with `{}`: 400. Unknown/malformed dayId or itineraryId: 404. Verify the original details remain unchanged.
7. Log in as another account, including an administrator if possible, and repeat POST/PATCH using the first account's itineraryId and dayId. Expect 404, not access to the private trip. Log out and repeat: expect 401. Log back into the owner and verify no changes occurred.
8. On a separate fresh itinerary, add days until there are exactly 60 (reusing cairo is valid). Day 60 succeeds with date equal to startDate + 59 calendar days. The next POST must return 400 and leave the count at 60. Editing an existing day at capacity must still succeed. The simultaneous-final-slot case is covered by the MongoDB integration test.

Do not change the canonical reference collections to test broken country relationships in your development database; that case is covered with isolated test fixtures. Report any unexpected status or response before requesting a commit. Commit, push, PR creation and merge remain pending explicit approval.
