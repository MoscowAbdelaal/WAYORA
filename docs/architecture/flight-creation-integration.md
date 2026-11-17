# Flight Creation and Airport-Local Time (FLT-03)

`FlightsModule` owns the `flights` collection. FLT-03 creates flights; cabin configuration (FLT-04), editing (FLT-05), cancellation (FLT-06), search (FLT-11) and status transitions (FLT-30) extend the same `Flight` model and `FlightStatus` enum rather than defining their own.

## Stored shape

| Field | Notes |
| --- | --- |
| `flightNumber` | Uppercase; the airline's code + 1–4 digits (e.g. `MS985`) |
| `airlineId` | ObjectId from the creating moderator's persisted `assignedProviderId`; never from the request |
| `departureAirport`, `arrivalAirport` | Seeded `iata_code` values only; names, cities, countries and time zones stay in the reference data |
| `departureTime`, `arrivalTime` | UTC instants (`Date`) |
| `departureLocalDate` | Departure airport's local calendar date (`yyyy-MM-dd`), the duplicate-detection key |
| `status` | `FlightStatus`; new flights are `Scheduled` |
| `cabins` | Embedded cabin categories, added by FLT-04 (see `flight-cabin-integration.md`) |

A unique index on `{ airlineId, flightNumber, departureLocalDate }` guarantees one flight number per airline per local departure date, even when requests run concurrently. The service also checks before inserting so the normal case gets a clear `409`.

## Flight status

`FlightStatus` (`flight-status.ts`) defines `Scheduled`, `Departed` and `Cancelled`, as in `database-conventions.md` §4 and FLT-30. FLT-03 only sets `Scheduled`. FLT-30 moves flights to `Departed` and enforces which actions each status allows (see `flight-status-lifecycle.md`). Cancellation belongs to FLT-06.

## Airport-local time conversion

`airport-time.ts` uses Luxon (`luxon@3.7.2`) with each airport's seeded IANA `time_zone`.

- `localTimeToUtc(local, timeZone)` accepts only `yyyy-MM-ddTHH:mm` (no seconds, `Z` or offset) and rejects impossible calendar values, including `T24:00`, which Luxon would otherwise roll over to the next day.
- Luxon silently moves a local time that falls in a daylight-saving gap and picks one offset for a repeated local time. To catch this, the helper tries every offset in effect around the given wall time and counts how many instants match:
  - none: the time doesn't exist (spring-forward gap), and it is rejected;
  - two: the time occurs twice (fall-back overlap), and it is rejected;
  - one: the time converts.
- Chronology is always compared on UTC instants, never on local strings. For example, `HND 18:00 → JFK 17:00` on the same date is valid, because it is 09:00Z → 22:00Z.
- `utcToLocalTime(date, timeZone)` formats a stored instant back into airport-local time. GEN-06 added the rest of the shared helpers here: `toLocalIso`, `flightDurationMinutes`, `isValidIanaZone` and the `toFlightSchedule` response mapper. The response convention is in `docs/api/api-conventions.md` §6.

Seeded zones that observe daylight saving: `Europe/London`, `Europe/Paris`, `Europe/Berlin`, `America/New_York`. The 2030 transitions used in the tests were checked against the runtime's time-zone data.

## Authorization

`@Authorize(UserRole.AirlineModerator)` handles authentication (`401`) and role (`403`). The service then loads the moderator's persisted assignment. A missing assignment, an airline that no longer exists, or a deactivated airline (ACC-15) all return `403`.
