# ITN-14 manual Swagger checklist

Manual Swagger testing was completed and reported as passing by the user on 2026-11-17. See [itn14-testing-report.md](itn14-testing-report.md#manual-swagger-acceptance) for the reported scope and final EGP/USD totals. The following scenarios remain a reusable checklist for future runs; examples do not represent an exact transcript of the completed session.

Restart the backend for this branch. With PORT=4000, Swagger is http://localhost:4000/api/docs and base URL http://localhost:4000/api. Log in through POST /api/auth/login, then confirm the owner ID through GET /api/auth/me; changing an Authorization header does not replace the browser cookie.

1. Create a disposable owned itinerary with at least three days; obtain stable itinerary/day IDs from detail. Prefer two consecutive cairo days followed by another seeded city to test grouping. Confirm EGP/GBP exist in the seeded Countries.csv currencies before using the examples.
2. POST /api/itineraries/{id}/days/{dayId}/budgets:

```json
{"category":"Food","amount":0.10,"currency":"EGP"}
```

Expect 201 with a stable budget _id. Add another Food entry for 0.20. GET the day budgets: expect 200 with both entries. GET /api/itineraries/{id}/budget-summary: expect EGP Food and total "0.30". Calculated amounts are strings; entry amounts remain JSON numbers.

3. Add Accommodation, In-city Transport and Activities entries. Verify each contributes only to its category. PATCH /api/budgets/{budgetId} with a new amount/category/currency and verify totals change on the next GET. DELETE the entry and verify it disappears and totals decrease; repeat deletion returns 404.
4. Add Food amount 2 in GBP to an Egyptian day. Expect a separate GBP bucket, not conversion or mixing with EGP. Zero amount is valid. Empty day lists and an itinerary with no costs should return valid empty arrays.
5. Create an activity through ITN-10 with {"name":"Museum","cost":5,"costCurrency":"EGP"}. Expect 201; Activities increases by exactly "5.00". Update its cost and verify the difference; delete it and verify its contribution disappears. Do not manually re-enter that same expense as another Activities budget entry.
6. Create a transport entry through ITN-16 with original currency EGP and amount 6 assigned to the day. Its amount must appear once under intercityTransport and in the total, not under In-city Transport. Edit/delete it and verify summaries refresh.
7. Add costs to multiple days. GET itinerary detail: inspect each city group's budgetSubtotals. Reorder days and change a day's city; verify group membership/subtotals change while itinerary totals remain the same. Change startDate and verify summary day numbers/dates reflect the current order/date.
8. Delete a disposable day with {"confirm":true}. Its manual budgets, activities and assigned transport entries should disappear from totals; survivor IDs/costs remain intact. This test is destructive to the selected disposable day only.
9. Try missing fields; Other or food category; unsupported currency/name; negative/string/boolean/null amount; 0.001; amount >999999999.99; another itinerary's day; and injected ownerId/dayId fields. Expect 400 for invalid fields, 404 for unknown/foreign target days, and no stored changes. Empty PATCH returns 400.
10. Try a priced activity without costCurrency or with an unknown code. Expect 400. Currency without a cost is also rejected. Clearing cost with null also clears its currency. If a real legacy priced activity lacks currency, summary status must be incomplete with an unresolvedCosts record; repair only with the owner's known original currency via PATCH /api/activities/{id}. Do not guess a currency or alter unrelated data to create this case.
11. Log out and log in as a confirmed second user. Budget create/list/edit/delete and GET summary for the first user's itinerary must return 404, including if the itinerary is Public. Verify original data is unchanged as owner. No access cookie returns 401.

Preferred-currency conversion belongs to ITN-18 and must not be marked tested here. The deprecated single city-group budgetSubtotal stays null; use the source-currency budgetSubtotals array and check budgetStatus/unresolvedCosts before treating the totals as complete.
