# ITN-27 itinerary booking links: UI verification

## Automated evidence

The itinerary editor tests cover eligible flight selection, exclusion of a cancelled booking, linking to a day, showing an existing hotel link, unlinking it, and refreshing the itinerary budget data. GitHub Actions run 48977640539 passed on PR #320 final head `54b1154a94c6a05441c5d564d68bda506605b3f8`; the PR was merged as `f352009`.

## Manual browser steps

Use a Registered User account that owns a Private itinerary with at least one day and has one Confirmed or Completed flight booking and one Confirmed or Completed hotel reservation. Do not use another account's bookings.

1. Open **My itineraries**, open the itinerary editor, and locate **Linked bookings** on a day card.
2. Select **Flight** and choose the owned flight by its booking reference and route. Click **Link booking**.
3. Confirm the flight appears under the selected day, disappears from the available booking choices for other days in the same itinerary, and the budget summary reflects its full booking total under intercity transport.
4. Select **Hotel**, choose the owned hotel reservation by its booking reference and stay details, and link it to a day.
5. Confirm the hotel appears under the selected day and its full total is reflected under Accommodation.
6. Refresh the page. Confirm both links remain attached to their selected days and the budget totals remain unchanged.
7. Unlink one booking. Confirm its source reservation/flight booking remains Confirmed or Completed and only its contribution is removed from this itinerary's budget.
8. If a Pending Payment, Expired, or Cancelled booking is available in the account, confirm it is not offered. If its status changes after the editor loads, attempting the stale choice must show the backend rejection and must not alter the budget.
9. Open the same itinerary under a different Registered User. Confirm the backend denies access and does not reveal linked booking data.

## Current status

Manual browser verification has not been performed by the implementation agent. Record the browser and account-independent result in the PR before marking the requirement fully accepted.
