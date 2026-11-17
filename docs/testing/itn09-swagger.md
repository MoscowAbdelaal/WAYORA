# ITN-09 manual Swagger checks

Use the backend's configured port; with PORT=4000, Swagger is http://localhost:4000/api/docs. Log in using POST /api/auth/login, then confirm the intended owner through GET /api/auth/me. The HttpOnly cookie controls identity; a bearer header does not replace it.

1. Create a disposable itinerary with a known startDate. Choose two distinct seeded canonical city_id values, called A and B below; submit their real IDs, not the letters or names.
2. POST /api/itineraries/{id}/days four times using cityId values A,A,B,A. Expect 201 and groups A(2),B(1),A(1). Check canonical names, ordered dayIds, counts and date ranges. Each group currently reports budgetSubtotal null and budgetStatus pending-itn14.
3. GET /api/itineraries/{id} and GET /api/itineraries. Expect 200 with matching groups.
4. PATCH /api/itineraries/{id}/days/{thirdDayId} with cityId A. Expect A(4). Restore B; expect the original three groups.
5. DELETE /api/itineraries/{id}/days/{thirdDayId} with body {"confirm":true}, on this disposable itinerary only. Expect A(3), intact survivor IDs and sequential dates.
6. Add a B day. PATCH /api/itineraries/{id}/days/reorder with {"dayId":"<B day ID>","position":2}. Expect A(1),B(1),A(2) and preserved IDs.
7. PATCH the itinerary startDate, then GET detail. Expect all group date ranges to shift consistently.
8. Attempt add with missing cityId, null, a display name or unknown ID. Expect 400 and unchanged groups.
9. Log out and log in as a second account; verify its distinct ID through /api/auth/me. Private detail and day mutations must return 404; the itinerary must be absent from that user's own list. Verify owner data is unchanged. Unauthenticated detail returns 401.

Do not mark subtotal testing passed: actual values, currencies and recalculation await ITN-14.
