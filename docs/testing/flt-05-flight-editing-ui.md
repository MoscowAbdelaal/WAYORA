# FLT-05 Flight Editing UI Verification

Run these checks as an airline moderator after the FLT-05 change is merged and the app is running. Use a disposable scheduled flight and test account; do not edit a flight with a real booking.

## Before any booking exists

1. Sign in as an Airline Moderator assigned to the airline that owns a scheduled flight with at least one cabin.
2. Open **Your flights**, then open that flight's management page.
3. In **Schedule**, confirm the departure and arrival airport pickers show the current airports and the time fields show each airport's local time.
4. Change the departure airport to another seeded airport in a different city. Keep the arrival airport different, and set both local departure and arrival times to valid future values for the selected airports.
5. Save. Confirm the flight route and local times update. If the schedule time changed, confirm the page reports the number of confirmed booking owners notified (this test flight should have none).
6. Try selecting the same airport for departure and arrival. Confirm the form prevents saving and shows a field-level message.

## After a booking exists

7. Create a second disposable scheduled flight and make a test booking for it. Keep the booking in any state; the airport restriction applies even if it later expires or is cancelled.
8. Return to the moderator's flight editor and attempt an airport change with both local times supplied.
9. Confirm the backend rejects the update with a clear conflict message and the route remains unchanged after refreshing the page.
10. Confirm time-only edits remain available for a Scheduled flight and still show the schedule notification notice.

## Authorization

11. Sign in as a different airline moderator and attempt to open the same management URL. Confirm the page/API does not allow editing another airline's flight.
12. Repeat as a registered user or guest. Confirm editing is unavailable and the backend rejects any direct request.
