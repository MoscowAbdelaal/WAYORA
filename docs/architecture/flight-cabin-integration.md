# Flight Cabin Configuration (FLT-04)

Cabins are embedded in their flight as `Flight.cabins[]`, following `database-conventions.md` §2. A flight has a bounded set of at most four cabins, they always belong to that flight, and they are read together with it. Keeping them in the flight document also lets FLT-22 reserve seats with one atomic update on a single document.

## Shared definitions

- `CabinType` (`modules/flights/cabin-type.ts`): `Economy`, `Premium Economy`, `Business`, `First`. These match `api-contracts.md` §10.B. Search, booking, and other modules must import this enum rather than redefine the categories.
- `Cabin` subdocument (`schemas/cabin.schema.ts`):

| Field | Meaning |
| --- | --- |
| `_id` | Cabin ID (`cabinId` in later routes) |
| `type` | `CabinType`; unique within the flight |
| `totalSeats` | Whole number > 0; total sellable seats |
| `price` | Whole number > 0, **minor units**; paired with the persisted `currency` code from the shared PAY-04 platform-currency service |
| `currency` | The configured platform transaction currency; assigned by the server, never accepted per cabin |
| `freeBaggageAllowance` | Whole number of free checked bags (≥ 0) |
| `maxBaggageWeightKg` | Kilograms per bag (> 0); FLT-08 extra bags use the same limit |

Schema validators repeat these rules, so values that skip the DTO checks are still rejected when the update runs.

## Adding cabins

`POST /api/flights/:id/cabins` is handled by `FlightCabinsService.addCabins()`:

1. Resolve the moderator's airline from the persisted `assignedProviderId` using `FlightsService.resolveOwnAirline()`. A missing assignment, a missing airline, or a deactivated airline gives `403`.
2. Load the flight. A missing flight gives `404`. A flight of another airline gives `403`. A flight that is not `Scheduled` gives `409`.
3. Reject categories that already exist on the flight (`409`). DTO validation has already rejected categories repeated within the request (`400`).
4. Run one `findOneAndUpdate`. It matches only if the flight still belongs to the airline, is still `Scheduled`, and has none of the requested categories (`'cabins.type': { $nin: [...] }`), and it appends every new cabin with a single `$push`/`$each`. The write is atomic on one document, so two concurrent requests can never both add the same category, and a request never saves only some of its cabins.

## For downstream modules

- **Read cabins:** `FlightCabinsService.getFlightCabins(flightId)` returns `{ flightId, cabins }` for any flight (`404` if it is missing). `FlightsModule` exports the service. Callers apply their own visibility rules, such as hiding non-`Scheduled` flights or deactivated airlines in search.
- **FLT-22 seat holds:** query `cabins.type`, `cabins.totalSeats`, `cabins.bookedSeats` and `cabins.heldSeats`, as in the `database-conventions.md` example. FLT-05 added both counters to the `Cabin` schema with a default of `0`. Cabins created before that have no counter fields, so read them with `$ifNull: [..., 0]`.
- **FLT-05 cabin edits:** `PATCH /api/flights/:id/cabins/:cabinId` is implemented (see `flight-editing-integration.md`). It never reduces `totalSeats` below booked plus held seats.
- **FLT-08 extra baggage:** `PUT /api/airlines/:id/baggage-policy` sets the extra-bag price and the maximum number of extra bags. The weight limit for extra bags is the cabin's `maxBaggageWeightKg`.
- **PAY-04:** the cabin API exposes `currency` next to `price`; records whose currency differs from the current configuration fail closed. See `platform-currency.md` before changing the configured code.
