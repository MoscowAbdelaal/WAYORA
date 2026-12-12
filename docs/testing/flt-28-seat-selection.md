# FLT-28 Traveller Seat Selection — Manual UI Test

## Setup

1. Start the backend and frontend using the repository's normal development setup.
2. Sign in as a registered user whose email is verified.
3. Create or use a confirmed one-way flight booking. To test the return leg, use a confirmed round-trip booking with both segments scheduled and active airlines.
4. Open **My flight bookings**, then open the booking details.

## Scenarios

| Scenario | Steps | Expected result |
| --- | --- | --- |
| Choose a seat | In booking details, select a passenger and choose an available seat. | A success message identifies the seat and segment; the booking refreshes and shows the saved seat under the passenger. |
| Persist across reload | Reload the booking details page. | The passenger's saved seat remains visible and is marked as the current seat in the map. |
| Change a seat | Choose a different available seat for the same passenger and segment. | The new seat is saved; the old seat becomes available again. |
| Separate round-trip seats | Choose an outbound seat, switch to **Return flight**, and choose a different seat. | Both seats are saved and shown under the correct segment. Changing one leg does not remove the other leg's selection. |
| Separate passengers | Choose a seat for one passenger, select another passenger, and choose a different seat. | Each passenger retains their own seat. |
| Seat taken meanwhile | Open the same seat map in two sessions for different owners/bookings. Select the same seat from both; submit the second selection after the first succeeds. | The second save is rejected with a clear message and the map reloads to show the seat unavailable. |
| Ineligible booking | Open a cancelled, expired, completed, or payment-hold-expired booking. | The seat picker is absent. A pending booking with an active hold may use it. |
| Cabin layout | Test Economy or Premium Economy and Business or First. | Only seats in the booking's cabin are shown; unavailable seats cannot be selected. |

## Notes

- Seat selection is free. Availability on the map is informational; the backend checks it again when saving.
- A return seat cannot be selected for a one-way booking.
- These are owner-run manual scenarios. Automated coverage and GitHub Actions results are tracked in the PR and `docs/requirements-validation/wayora-requirements-validation.canvas.tsx`.
