# ITN-10 manual Swagger scenarios

Use the configured backend port. For PORT=4000: base URL http://localhost:4000/api and Swagger http://localhost:4000/api/docs. Restart the backend to load the implementation before testing. These scenarios are pending manual execution, not reported PASS.

1. POST /api/auth/login as an itinerary owner, then GET /api/auth/me to confirm identity. Swagger uses the HttpOnly access cookie. Obtain a disposable owned itinerary and its stable day _id through GET /api/itineraries/{id}. Use a day with cityId cairo if testing seeded attraction att-1; verify those records exist in your reference dataset.
2. POST /api/itineraries/{id}/days/{dayId}/activities with {"name":"Custom walk"}. Expect 201 with activity _id, name and empty description, without required time/cost/attraction fields. Save activity _id.
3. PATCH /api/activities/{activityId} with {"description":"Walk beside the river","time":"09:30","cost":12.50}. Expect 200, same ID, time 09:30 and numeric cost 12.5. GET itinerary detail and verify matching activity under the same day.
4. POST another activity with {"name":"Pyramids visit","attractionId":"att-1","cost":0} on the matching cairo day. Expect 201 with preserved canonical attractionId and zero cost. Custom activities remain valid without this reference.
5. Try unknown attractionId, an attraction display name, or a seeded attraction belonging to another city. Expect 400 on both create and edit, with original data unchanged.
6. Try missing/blank/null/non-string name; invalid time 24:00; negative cost; cost 0.001; string cost "12.50"; boolean cost; or unknown body ownership/day fields. Expect 400. Empty PATCH also returns 400.
7. PATCH the linked day to another valid city. Expect 400 until all attraction links are cleared. PATCH the linked activity with {"attractionId":null,"time":null,"cost":null}; expect 200 and cleared optional values. Changing city can then succeed.
8. Try POST using a nonexistent day or the day ID from another owned itinerary with the original itinerary ID. Expect 404 and no new activity. Unknown activity IDs on PATCH/DELETE also return 404.
9. Reorder the activity's day through ITN-08 and GET detail. Expect stable day/activity IDs, descriptions and costs preserved at the new position. City grouping budgetSubtotal remains null/pending-itn14.
10. Log out and log in as a second user; verify a different ID with /api/auth/me. POST to the owner's day and PATCH/DELETE its activity must return 404, including if itinerary visibility is Public. Confirm as owner that data is unchanged. Without an access cookie expect 401.
11. DELETE /api/activities/{activityId}. Expect 200 with {"deleted":true}; GET detail should omit it. Delete a disposable day containing another activity using {"confirm":true}; editing that removed activity must return 404.

Currency selection, conversions, group/budget totals, image uploads and external booking are outside ITN-10. Do not mark their testing complete here. Costs are decimal amounts, not minor-unit integers, following the user's selection.
