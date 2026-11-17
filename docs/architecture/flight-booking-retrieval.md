# Flight Booking Retrieval (FLT-25)

## Read boundaries

`GET /api/flight-bookings` derives the owner from the authenticated access-token session and queries only that user's booking records. It accepts no client-supplied account ID. `GET /api/flight-bookings/:id` applies the same owner filter for registered users; administrators may inspect any booking per ACC-11. A missing, malformed, or non-owned ID returns the same `404` response.

The response reads `status`, passengers, baggage selections, and `totalAmount` from the persisted `FlightBooking`. Flight and cabin descriptions are resolved from their source records. Round trips return one booking with outbound and return segments. If a referenced flight, airline, or cabin record is missing, the service fails with a generic `503` rather than returning incomplete or misleading booking details.

## Grouping rules

- `Cancelled` and `Expired` booking statuses go in the `cancelled` group. Their persisted status is returned unchanged, so clients can distinguish an airline/user cancellation from an expired payment hold.
- `Completed` bookings go in `past`. Other statuses go in `past` once the latest segment's arrival instant is at or before the current UTC time; otherwise they go in `upcoming`.
- A round trip remains `upcoming` until its return segment has arrived.
- `upcoming` sorts by next departure ascending; `past` sorts by latest arrival descending; `cancelled` sorts by creation time descending.

This makes date grouping independent of any client-supplied status and keeps booking lifecycle status authoritative. The `cancelled` group name includes expired holds because the API contract has exactly three groups and expired bookings cannot become active trips.

## Booking reference prerequisite (FLT-23)

Each new booking receives an opaque 16-character uppercase hexadecimal reference generated from 8 cryptographically random bytes. A unique sparse MongoDB index enforces uniqueness. The same persisted reference is returned on booking creation, list, and detail responses; idempotent retries replay the original record and reference. A legacy booking missing this field is assigned a reference once on first read using a conditional update, without changing status, inventory, or `updatedAt`.
