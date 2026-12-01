# ITN-20 Swagger acceptance scenarios

Use http://localhost:4000/api/docs after restarting the updated backend. Use fresh test itineraries and two different accounts. Log in through POST /api/auth/login in the same browser/host so the cookie is sent.

1. As account A, create an itinerary with `{ "title": "Visibility acceptance", "countries": ["EG"], "startDate": "2026-12-31" }`. Expect 201 and visibility Private. Save its _id. Confirm public search does not include it, and GET /api/itineraries/public/{id} returns 404.
2. As A, PATCH /api/itineraries/{id} with `{ "visibility": "Public" }`. Expect 200, Public, and unchanged trip fields/ID. GET /api/itineraries/public/search must include it. Public details must return 200 with canonical country names and author name, without email/password/account internals.
3. Log out or use a private browser window. Both public endpoints must still work without login. Management PATCH without authentication must return 401.
4. Log in as B and open A's public details: 200. Attempt to PATCH visibility, PATCH title, or DELETE A's itinerary: all 404. Repeat with an administrator account if available: there is no owner bypass.
5. Log back in as A and set visibility Private: 200. Immediately repeat public search and public detail: absent from results/count and 404 respectively. A can still open it through the personal GET /api/itineraries/{id} endpoint.
6. Try visibility values public, Friends, null, true, 1, or an array: 400, no stored changes. Passing visibility on initial creation is also rejected with 400.
7. Publish a fresh test itinerary, delete it as owner, then repeat public search/detail. It must be absent and return 404. Only delete the disposable itinerary you created for this scenario.
8. GET public search with page=1&limit=10: standard pagination shape. limit=51 and visibility=Private query injection must return 400.

The isolated automated tests cover deactivated authors and persistence without requiring you to alter existing account data. Report any unexpected result before authorizing a commit. No commit/push/PR action is part of this checklist.
