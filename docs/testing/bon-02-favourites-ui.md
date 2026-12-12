# BON-02 Favourites: UI Test Instructions

GitHub CI after merge identified missing auth context in the hotel-route tests and an ambiguous duplicate-link query in the favourites-list test. The ACC-07 CI follow-up PR #316 fixes these regressions; automated verification remains pending until its checks pass.

## Before you start

1. Start MongoDB, backend, and frontend with the normal local setup.
2. Ensure at least one active hotel and one public itinerary are available.
3. Sign in with a Registered User account; keep a guest browser session available for the guest checks.

## Registered-user flow

1. Open an active hotel detail page, such as `/hotels/<hotel-id>`.
2. Select **Save this hotel to favourites**. Confirm the control changes to **Remove from favourites**.
3. Refresh the page. Confirm it still shows the saved state.
4. Open a public itinerary at `/itineraries/explore/<itinerary-id>` and save it. Confirm the saved state persists after refresh.
5. Open `/favourites` from the navigation or by entering the route. Confirm both saved entries appear with their names, hotel location or itinerary summary, and **View details** links.
6. Follow each details link. Confirm it opens the correct hotel or itinerary.
7. Select **Remove** for one entry. Confirm it disappears immediately; refresh and confirm it remains removed.
8. Remove the last item. Confirm the empty-state message explains how to add favourites.

## Guest and role checks

1. Sign out and open a hotel or public itinerary detail. Confirm the save control offers a sign-in link that returns to the viewed item after login.
2. As a guest, open `/favourites`. Confirm the route sends you to `/login` and preserves `/favourites`; after login it returns to the list.
3. Sign in as an Administrator or moderator. Confirm save/remove controls and the Favourites navigation item are not shown. If the route is opened directly, access is denied by the frontend role policy and backend authorization remains authoritative.

## Failure checks

1. Temporarily stop the backend and attempt to load `/favourites`. Confirm a friendly retry state appears.
2. Restore the backend and retry. Confirm saved entries load normally.
3. Attempt to save a hotel that has been deactivated or an itinerary that is no longer public; confirm an error is shown and the item is not displayed as saved.
