# API Conventions — REST & HTTP Contracts

## 1. Base URL & Route Prefix
All backend REST routes are mounted under the `/api` prefix:
`http://localhost:4000/api/<resource>`

Swagger documentation is available at:
`http://localhost:4000/api/docs`

## 2. HTTP Methods Semantics
- `GET`: Safe, idempotent resource retrieval.
- `POST`: Resource creation, non-idempotent actions (e.g. holds, payments, cancellations).
- `PUT`: Complete resource replacement or idempotent configuration replacement (e.g. policies).
- `PATCH`: Partial resource updates (e.g. profile update, post edit).
- `DELETE`: Resource removal or deactivation.

## 3. Pagination, Filtering & Sorting (GEN-05)
Every list endpoint longer than 10 items must be paginated with a default page size of 10.

### Query Parameters:
- `page`: 1-based page number (default: `1`)
- `limit`: Items per page (default: `10`, max: `50`)
- `sort`: Field to sort by (e.g. `price`, `duration`, `departureDate`)
- `order`: `asc` or `desc` (default: `asc`)

### Standard Paginated Response Shape:
```json
{
  "items": [],
  "total": 42,
  "page": 1,
  "limit": 10,
  "totalPages": 5
}
```

### Empty collections and searches (GEN-04)
A valid list or search query with no matches returns `200` and an empty array in the endpoint's collection field. Keep the endpoint's ordinary response shape and any criteria, filters, or pagination metadata; report zero pages and no next or previous page when pagination metadata is present. For example, a search response is:

```json
{
  "items": [],
  "total": 0,
  "page": 1,
  "limit": 10,
  "totalPages": 0
}
```

An endpoint with a named collection and nested pagination keeps that shape:

```json
{
  "accounts": [],
  "pagination": {
    "page": 1,
    "limit": 10,
    "total": 0,
    "totalPages": 0,
    "hasNextPage": false,
    "hasPreviousPage": false
  }
}
```

Search responses retain endpoint-specific `criteria` and `filters` alongside the empty page. Empty data does not bypass authentication, role, or ownership checks. Invalid input, unavailable persistence/reference data, and requests for a missing individual resource keep their normal error responses.

## 4. Standard Error Response Shape
All error responses from the backend follow a deterministic JSON format:
```json
{
  "statusCode": 400,
  "timestamp": "2026-10-16T18:00:00.000Z",
  "path": "/api/flights/search",
  "message": "minPrice cannot exceed maxPrice",
  "error": "Bad Request"
}
```

## 5. Security & Cookie Conventions (ACC-19)
- Authentication is handled exclusively through `httpOnly`, `Secure`, `SameSite=Strict` cookies.
- The backend sets `Secure` when `NODE_ENV=production`. Local development over plain HTTP omits only `Secure` so localhost authentication works; deployments must use HTTPS and production mode.
- No bearer tokens in headers and no tokens stored in client `localStorage` or `sessionStorage`.
- Frontend checks authentication state by calling `GET /api/auth/me`.

## 6. Flight Date-Time Convention (GEN-06)
Flight times are stored and compared as UTC instants. Every response that returns a flight's times includes the same `schedule` object, built by one backend mapper (`toFlightSchedule` in `backend/src/modules/flights/airport-time.ts`):

```json
"schedule": {
  "departure": { "utc": "2030-12-05T10:00:00Z", "local": "2030-12-05T12:00:00+02:00", "timeZone": "Africa/Cairo" },
  "arrival":   { "utc": "2030-12-05T15:15:00Z", "local": "2030-12-05T15:15:00+00:00", "timeZone": "Europe/London" },
  "durationMinutes": 315
}
```

- `departure` is in the **departure** airport's local time, and `arrival` in the **arrival** airport's local time.
- `utc` is the ISO 8601 UTC instant. `local` is the ISO 8601 local date-time with the UTC offset in effect at that instant, so daylight saving time is included. `timeZone` is the airport's IANA zone from the seeded `Airports.csv`. It is never inferred from the country, never a fixed offset, and never copied into flight records.
- `durationMinutes` = arrival instant − departure instant. It is correct across time zones and DST changes. Sorting by `duration` uses the same calculation.
- **Dates can change across time zones.** A westbound flight can arrive at an earlier local clock time, or on an earlier local date, than it departed (e.g. `HND 2030-12-06T00:30 → JFK 2030-12-05T23:30`). This is valid; only the UTC instants decide order.
- **Frontend:** display `local` as-is (it already carries the right offset). Do not re-convert `utc` with the browser's time zone, and do not compute durations from local strings.

### Where `schedule` appears
`POST /api/flights` and `PATCH /api/flights/:id` (the `flight` object), every `GET /api/flights/search` item (both segments of a round trip), `GET /api/flights/:id`, the `flight` object of the FLT-29 airline booking list `GET /api/flights/:id/bookings`, and each segment's `flight` in `POST /api/flight-bookings/summary`.

The older fields stay as they are: `departureTime`/`arrivalTime` (UTC with milliseconds), `departureLocalTime`/`arrivalLocalTime` (`yyyy-MM-ddTHH:mm` without offset), and the details endpoint's nested `time`/`localTime`/`timeZone`/`utcOffset`. New code should use `schedule`.

### Input
Flight creation and editing (FLT-03/05) take airport-local `yyyy-MM-ddTHH:mm` times. Two kinds of local time are rejected with a field-level `400`, because no single instant can be chosen without guessing:
- times that do not exist because of a daylight-saving jump (spring forward);
- times that occur twice because of a daylight-saving fall-back.

Search dates (`departureDate`, `returnDate`) are local calendar dates at the departure airport of each segment. A local day can be 23 or 25 hours long.

### Missing or invalid airport time zones
These are configuration problems, never guessed or replaced with UTC:

| Case | Result |
| --- | --- |
| Seeding | The seed is rejected, listing each bad airport |
| Application startup | One error is logged listing the bad airports; the app still starts |
| Creating or editing a flight | `503` |
| Single-flight responses (create/edit result, details, FLT-29 booking list) | `503` |
| Search on a route with a bad airport | `503`. Other routes are unaffected. |
| Lists that mix flights (booking summary) | That airport's `local` and `timeZone` are `null`; `utc` is kept |
| Notifications | The time is shown in labelled UTC instead of a wrong local time |

Every case is logged.
