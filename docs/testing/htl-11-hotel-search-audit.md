# HTL-11 Hotel Search Audit

## Requirement

The workbook requires guests and registered users to search active hotels by city or country, dates, guest count, and room count (default 1). A result must have enough rooms free for the full stay whose combined occupancy fits the guests. Check-out must follow check-in, and check-in cannot be in the past.

## Implementation reviewed

- `GET /api/hotels/search` is public and returns the same search results to guests and registered users.
- Search requires a canonical seeded city or country; when both are supplied they must match.
- Dates are checked as real calendar dates, check-in cannot precede the current UTC date, and check-out must be after check-in.
- `guests` and `rooms` are positive whole numbers; omitted room count defaults to one.
- Only Active hotels with enough qualifying rooms are returned. Each room must be Active, available across the full half-open stay, not blocked on any night, and not claimed by a Confirmed reservation or unexpired Pending Payment hold. The requested room count must fit the guests' combined maximum occupancy.
- Search tests also cover empty results for blocked or insufficient rooms, invalid locations/dates, pagination, and the defaults in the response.

## Verification

- `hotel-search.service.spec.ts`: 9 tests passed.
- `hotels.e2e-spec.ts`: 44 tests passed, including guest and registered-user parity, active hotel filtering, dates, canonical location, occupancy, room count, and blocked-room behavior.

## Outcome

HTL-11 is implemented and verified. No code gap was found during this review.
