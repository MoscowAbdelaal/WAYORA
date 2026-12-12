# Flight Status Lifecycle (FLT-30) and Hand-off to Booking Owners

All flight status rules live in `backend/src/modules/flights/flight-status.ts`. No endpoint or service may compare `flight.status` itself; use the helpers below. The API behaviour is summarized in `docs/api/api-contracts.md` §3.

## Statuses and transitions

| From | To | How |
| --- | --- | --- |
| *(new)* | `Scheduled` | Flight creation (FLT-03); the schema default |
| `Scheduled` | `Cancelled` | `POST /api/flights/:id/cancel` (FLT-06), only while the departure time is still in the future |
| `Scheduled` | `Departed` | From the UTC departure instant (`departureTime <= now`) |

`Cancelled` and `Departed` are final. The schema validates `status` against the `FlightStatus` enum, and no request DTO accepts a `status`: it is rejected as an unknown field (`400`).

## Effective status

The stored status can lag behind time, so every operation uses the **effective** status. A stored `Scheduled` flight whose `departureTime` is at or before `now` is `Departed`. Only UTC instants are compared.

| Helper | Use |
| --- | --- |
| `effectiveFlightStatus(flight, now)` | The status to report and to decide on; `toFlightResponse()` returns it |
| `assertFlightAllows(flight, action, now)` | `409` naming the effective status for `edit`, `configure cabins`, `cancel` or `book` |
| `bookableFlightFilter(now)` | `{ status: 'Scheduled', departureTime: { $gt: now } }`. Include it **in the same query or atomic update** as the action, so a flight that departs or is cancelled concurrently is never matched. It **replaces the old `BOOKABLE_FLIGHT_FILTER` constant**, which could not express the time condition. |
| `canFlightTransition(from, to)`, `flightStatusesThatCanBecome(to)` | The transition table above |

`now` comes from the injectable `FLIGHT_CLOCK` (`flight-clock.ts`). Tests replace it with a fixed clock instead of waiting.

## Where it is enforced

| Feature | Pre-check | Atomic condition |
| --- | --- | --- |
| Search (FLT-11) | — | `bookableFlightFilter(now)` in the aggregation `$match` |
| Schedule edit (FLT-05) | `assertFlightAllows(…, 'edit')` | filter in the conditional update |
| Cabin edit / add cabins (FLT-04/05) | `edit` / `configure cabins` | filter in the conditional update |
| Baggage override set/clear (FLT-08) | `edit` | filter in the update (previously unconditional) |
| Cancellation (FLT-06) | `cancel` | filter in the transactional update |
| `reserveSeats()` / `confirmHeldSeats()` (FLT-22/23) | — | filter in the conditional update; a rejection names the effective status (`book`) |
| Create/edit/cancel responses | `toFlightResponse(…, now)` returns the effective status | — |

## Departure job

`FlightDepartureJob` runs every minute (`@nestjs/schedule`, `ScheduleModule.forRoot()` in `AppModule`). It performs one `updateMany({ status: 'Scheduled', departureTime: { $lte: now } }, { status: 'Departed', departedAt: now })`, served by the `{ status, departureTime }` index. The update is conditional and idempotent: Cancelled, already Departed and future flights are never touched, and repeated or overlapping runs change nothing. Correctness never depends on the job. A failed run is logged and retried on the next tick.

## Hand-off

### hassanazzazy (FLT-22 / FLT-23 / GEN-11)
- Use `reserveSeats()` / `confirmHeldSeats()` as before. They now also reject flights whose departure time has been reached (`409 This flight is Departed and cannot be booked`), even if the stored status is still Scheduled.
- **Payment that succeeds after departure:** `confirmHeldSeats()` rejects it, like a payment after expiry or cancellation, so route it to the refund workflow.
- If you query flights directly, use `bookableFlightFilter(now)` (not a status-only condition).
- **Resolved by GEN-11:** confirmed bookings move to `Completed` only after the final flight segment has arrived. The flight-booking completion job evaluates each confirmed booking and performs a conditional status update. Pending Payment bookings remain governed by their hold deadline; provider cancellation is the separate case that closes an unpaid booking as `Expired` because its flight can no longer be paid for.

### FLT-17 (flight details) and other readers
- Report `effectiveFlightStatus(flight, clock.now())`, never the stored value.

## Open questions (not defined by the specification)
- **Job frequency:** every minute (team decision).
- **Boundary:** Departed from the exact departure instant (team decision; matches search).
- **`departedAt`:** recorded by the job (team decision). It stays `null` for flights that were already Departed or were Cancelled.
- **User-initiated booking cancellation after departure (FLT-09/FLT-26):** not covered here.
