# HTL-02 hotel details audit

**Official requirement:** Guests and registered users can view a hotel's
profile, photos, amenities, check-in/out times, cancellation policy, rating,
reviews, and date-specific available rooms.

## Evidence reviewed

- `frontend/src/app/hotels/[id]/page.tsx` loads hotel details and, when date
  parameters are present, the available rooms for those dates.
- `frontend/src/features/hotels/hotel-details-view.tsx` renders the profile,
  photos, amenities, check-in/out, cancellation policy, rating, reviews, and
  room/date states.
- `backend/src/modules/hotels/hotels.service.ts` assembles public hotel
  information and persisted review aggregates; `HotelAvailableRoomsService`
  returns availability for the full requested stay.
- Guest access is public; the API does not require authentication for hotel
  detail reads.

## Verification

- Frontend detail route and component: 2 files, 12 tests passed. Coverage
  includes the full profile fields, policy/reviews, available rooms, preserved
  search criteria, invalid dates, empty optional data, and not-found/error
  states.
- Backend `test/hotels.e2e-spec.ts`: 36 tests passed during the immediately
  preceding HTL-01 audit on the same source commit, including persisted hotel
  detail fields, saved policy and review data, and room availability behavior.

## Outcome

**Implemented and verified.** Required details are returned and rendered for
public visitors; dated room availability is loaded separately and does not
invent availability when the check fails.
