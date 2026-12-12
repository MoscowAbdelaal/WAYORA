# GEN-11 hotel provider cancellation checks

Run these checks after the GEN-11 branch is deployed to your test environment. Use a disposable confirmed hotel reservation and a Hotel Moderator assigned to that hotel.

## Swagger check

1. Sign in as the assigned Hotel Moderator in Swagger using the access cookie.
2. Open `POST /api/hotel-bookings/{id}/provider-cancel`.
3. Enter the confirmed reservation ID and execute without a request body.
4. Confirm the response is `200`, the status is `Cancelled`, `refundPercentage` is `100`, and the refund amount equals the reservation total.
5. Execute the same request again. It should return the original result without creating a second refund or notification.
6. Try a reservation belonging to a different hotel. It should return `404`. Try as a traveler or signed-out guest; expect `403` and `401`, respectively. A pending reservation should return `409`.

## Hotel moderator dashboard

1. Sign in as the Hotel Moderator assigned to the hotel with the confirmed reservation.
2. Open **Dashboard → Hotel reservations** and load the assigned hotel's reservations.
3. Confirm that a **Cancel · full refund** action appears for a confirmed reservation and does not appear for pending, cancelled, completed, or expired reservations.
4. Select the action and confirm the prompt. The row should refresh to `Cancelled`, the action should disappear, and a success message should say a full refund was requested.
5. Sign in as the traveler who owns the reservation. Confirm the reservation remains visible in the cancelled group, a booking-cancellation notification is present, and the refund status appears as pending until the refund worker reconciles it.

## Recovery cases

- Cancel a pending reservation and confirm the UI displays the backend conflict without changing the reservation.
- Stop the backend before confirming and verify the UI shows an error while retaining the reservation row.
- Retry after a successful provider cancellation; verify the original cancellation is shown and no duplicate refund or notification appears.
