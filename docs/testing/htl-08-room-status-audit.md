# HTL-08 Room Status Audit

## Requirement

The workbook requires a hotel moderator to inspect each room's status for a selected date range as Available, Booked with a reservation reference, or Blocked.

## Implementation reviewed

- `GET /api/hotels/:id/availability?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD` is restricted to the moderator assigned to that hotel.
- The date range is validated as a valid half-open range. Availability requires one bookable period to cover the full range with no intersecting block.
- `HotelReservationGuard` now provides the booking overlay used by room status. It returns room IDs and booking references for overlapping Confirmed reservations and unexpired Pending Payment holds. Expired holds do not appear as Booked.
- The endpoint returns `503` if its reservation adapter is missing, avoiding false Available or Blocked results when booking status cannot be read.
- The response includes only room ID, room name, status, and the reference for Booked rooms; it omits guest identity and payment details.

## Verification

- Hotel E2E suite: 44 tests passed, including authorization, invalid dates, Available/Booked/Blocked responses, booking-reference output, privacy fields, and expired-hold handling.
- Related hotel room and reservation unit suites: 26 tests passed.
- Full backend unit suite: 116 suites and 1,385 tests passed.
- Full backend E2E suite: 35 suites and 513 tests passed.
- Backend lint and production build passed.

## Outcome

HTL-08 is implemented and verified. The previously optional, unregistered booking overlay is now wired to the hotel reservation guard and required for status reads.
