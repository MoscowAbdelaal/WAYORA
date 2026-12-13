# FLT-28 Traveller Seat Selection — Manual UI Test

## Setup

1. Start the backend and frontend using the repository's normal development setup.
2. Sign in as a registered user whose email is verified.
3. Create or use a confirmed one-way flight booking. To test the return leg, use a confirmed round-trip booking with both segments scheduled and active airlines.
4. Open **My flight bookings**, then open the booking details.

## Pre-payment seat step

This flow starts after passenger details and before provider-policy acceptance and payment. Continue from the flight booking summary to create the temporary Pending Payment hold, then choose seats in the WAYORA cabin dialog. A hold is not a confirmed booking; it expires under the existing hold rules if the traveller leaves checkout.

| Scenario | Steps | Expected result |
| --- | --- | --- |
| Seat selection is required before payment | Enter passenger details for a seat-taking passenger, review the summary, and continue. | The cabin dialog opens before provider policies and payment. Payment/policy steps remain unavailable until each adult/child has a seat for each segment. |
| Infant does not need a seat | Include an infant under 2 on the outbound local departure date. | The infant is labelled as not needing a seat and is excluded from required seat count. |
| Cabin layout and availability | Inspect Economy/Premium Economy and Business/First; compare available and unavailable seats. | Layout uses the cabin's configured seat count and 3+3 or 2+2 arrangement. Unavailable seats remain visible, disabled, and excluded from the available-seat count. |
| Round-trip seat selection | Select outbound and return separately for each seat-taking passenger. | The progress count includes both segments; one seat is saved per passenger per segment before policy review. |
| Seat becomes unavailable | Use another session to take a seat after opening the map, then select it in the first session. | The backend rejects the stale selection, the UI explains it, and the map can be refreshed to choose another seat. |
| Return from seat selection | Use Back or Escape before all required seats are selected, then continue again from the summary. | The booking remains a temporary hold, existing seat choices remain saved, and the traveller can resume the selection before policies/payment. |

After provider-policy acceptance and payment, the existing booking-details seat picker remains available for changing a seat where the booking is eligible.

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
