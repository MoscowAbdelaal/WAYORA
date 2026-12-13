# FLT-27 Flight Change: UI Test Instructions

## Before you start

1. Start MongoDB, backend, and frontend using the normal local setup.
2. Configure the Stripe test publishable key and webhook handling as used by the existing payment flow.
3. Sign in as a verified Registered User with a confirmed one-way booking. The replacement search needs a scheduled same-route flight with the same cabin and enough seats.

## Find a replacement flight

1. Open **My flights**, then open the confirmed booking details.
2. In **Change this flight**, choose a future departure date and select **Find matching flights**.
3. Confirm only available flights for the existing route, cabin, currency, and passenger count are listed. The booking's current flight should not be listed as its own replacement.
4. Search a date with no matching flights. Confirm the page displays a no-results message without changing the booking.
5. Search while the backend is unavailable. Confirm a friendly retryable message appears.

## Equal, lower, and higher fare paths

1. Select a replacement with the same cabin fare. Confirm the UI reports no fare difference. Request the change and confirm the booking detail refreshes with the replacement flight.
2. Select a lower-fare replacement. Confirm the refund amount is shown; request the change and confirm the booking updates and a refund status appears when the backend records it.
3. Select a higher-fare replacement. Confirm the total fare difference is shown and Stripe secure card fields appear. Complete with the project's test payment details; confirm the UI says payment is being verified and the flight only changes after backend webhook confirmation. Use **Refresh booking status** before attempting any repeated action.
4. Try a declined test payment. Confirm the old booking remains intact, a clear payment error appears, and the UI does not claim the change succeeded.

## Authorization and round-trip segment changes

1. Open the page using a different registered account from the booking owner. The backend must reject a change request; the original booking remains unchanged.
2. Open a round-trip booking. Choose **Outbound flight**, search and change it using the same-fare path. Confirm the return segment stays unchanged. Repeat with **Return flight** and confirm the outbound segment stays unchanged. For higher and lower fares, verify the selected segment's fare adjustment and confirm no other segment changes.
3. Attempt to request the same change twice by refreshing/repeating. Confirm the booking is not changed twice and the displayed status is refreshed before another attempt.
4. After a successful change, use **Check cancellation refund** and confirm the original accepted cancellation policy is evaluated against the replacement outbound flight's departure date. Confirm cancellation remains available when the replacement is offered by a different airline, and that the resulting refund is visible on the booking.

Record browser, role, booking reference (do not share personal data), environment, and result in the QA tracker. Never paste card details or client secrets into chat.
