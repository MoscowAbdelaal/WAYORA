# Extra Baggage Pricing and Limits (FLT-08)

An airline moderator defines the **price per extra bag** and the **maximum number of extra bags per passenger**. This feature only stores the rules. Choosing bags during booking, validating a passenger's bag count, and adding fees to totals belong to FLT-19 and FLT-21.

## Levels and resolution

Rules are set at two levels (product-owner decision):

1. **Airline default:** `Airline.baggagePolicy`, set with `PUT /api/airlines/:id/baggage-policy`. This is the endpoint in the API contract, and it matches FLT-19's wording, "the airline's configured baggage limits and prices".
2. **Per-cabin override (optional):** `Cabin.extraBaggage` on one cabin of one flight. It is set with `PUT` and removed with `DELETE` on `/api/flights/:id/cabins/:cabinId/baggage-policy`.

The rules that apply to a cabin are resolved in this order:
- the cabin's override;
- otherwise the airline default;
- otherwise **no extra bags** (`source: "none"`, `maxExtraBagsPerPassenger: 0`, `extraBagPrice: null`).

Both levels use the same `ExtraBaggagePolicy` shape:

| Field | Rule |
| --- | --- |
| `extraBagPrice` | Whole number > 0, in minor units of the platform currency (PAY-04). A price is required even when the maximum is 0, because the spec says the price must be > 0 and is silent on that case |
| `currency` | Assigned by the server from `PlatformCurrencyService`; never accepted from the client and never converted. Reads fail closed (`503`) if it differs from the configured platform currency |
| `maxExtraBagsPerPassenger` | Whole number ≥ 0. **0 means no extra bags may be added.** The spec defines no upper limit, so none is enforced |

**Weight is never stored with the policy.** An extra bag's weight limit is always its cabin's `maxBaggageWeightKg` (FLT-04), read when the rules are requested. That way the free-bag and extra-bag limits can't drift apart.

## Endpoints

| Method | Route | Who | Notes |
| --- | --- | --- | --- |
| `PUT` | `/api/airlines/:id/baggage-policy` | Assigned airline moderator | Replaces the default; both fields required |
| `GET` | `/api/airlines/:id/baggage-policy` | Public | `configured: false` until a default is set |
| `PUT` | `/api/flights/:id/cabins/:cabinId/baggage-policy` | Moderator of the flight's airline | Replaces the cabin override; returns the effective rules |
| `DELETE` | `/api/flights/:id/cabins/:cabinId/baggage-policy` | Moderator of the flight's airline | Removes the override; returns the effective rules |

Authorization follows the other airline-moderator features:
- `401` without a session, and `403` for any other role.
- `403` when `:id` isn't the moderator's assigned airline, or when the flight belongs to another airline. The assignment is read from the database, never from the request.
- `403` for a deactivated airline. All flight-operations features block deactivated airlines; this is an assumption for FLT-08.
- `404` for a missing airline, flight, or cabin.
- Cabin overrides additionally require a `Scheduled` flight (`409` otherwise), as FLT-05 edits do.
- Numeric fields must be JSON numbers (`KeepRawValue`). Unknown fields such as `currency` or a weight are rejected (`400`).

## For the booking module (FLT-19 / FLT-21)

Inject `FlightBaggageService`, which `FlightsModule` exports:

```ts
const rules = await flightBaggage.getExtraBaggageRules(flightId, cabinId);
// { flightId, cabinId, source: 'cabin' | 'airline' | 'none',
//   extraBagPrice: number | null, currency: string | null,
//   maxExtraBagsPerPassenger: number, maxWeightPerBagKg: number }
```

- Reject any extra bags when `maxExtraBagsPerPassenger` is `0`, which includes `source: "none"`.
- Reject bags heavier than `maxWeightPerBagKg`.
- **Snapshot** `extraBagPrice` and `currency` onto the booking when it is created. A later policy change must not alter existing bookings, the same rule FLT-05 applies to cabin prices.
