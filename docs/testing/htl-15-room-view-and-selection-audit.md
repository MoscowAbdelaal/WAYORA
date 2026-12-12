# HTL-15 Hotel Room View and Selection Audit

## Requirement

The workbook requires guests and registered users to view all rooms free for the searched dates with room type, beds, maximum occupancy, nightly price, and total stay price, then select one or more rooms for booking.

## Implementation reviewed

- The public dated room endpoint returns only rooms free for every night. It excludes blocked, deactivated, incomplete-period, Confirmed-reservation, and active Pending Payment rooms.
- Each offer contains the room type, bed count, maximum occupancy, price per night, currency, and total price for the full stay. Invalid dates are rejected before pricing.
- Hotel details load the dated availability response and show those fields. The “Continue to reservation” link preserves dates and search context while passing the selected room.
- The reservation screen rechecks availability and lets the traveler select multiple rooms, assign guests within each room's occupancy, review the total, and submit the selected room IDs. The server remains authoritative if availability changes.

## Verification

- `hotel-available-rooms.service.spec.ts`: 5 tests passed, covering full-stay availability and pricing, selected-room validation, multiple-room totals, and invalid dates.
- `hotels.e2e-spec.ts`: 44 tests passed, including the public dated-room response shape, total stay pricing, and exclusion of rooms that are not free for the whole stay.
- `page.test.tsx` and `hotel-reservations.test.tsx`: 23 frontend tests passed, covering displayed room details, the reservation link, multi-room selection, and the server request containing the selected rooms.

## Outcome

HTL-15 is implemented and verified. No code gap was found during this review.
