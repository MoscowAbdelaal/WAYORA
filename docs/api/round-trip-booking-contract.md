# Round-Trip Booking Contract (FLT-12)

FLT-12 implements round-trip **search** (`GET /api/flights/search?tripType=round-trip`, see `api-contracts.md` §3). This page defines how the booking workflow books what the user selects there. It is a **contract only**: nothing below is implemented by FLT-12. The owners of FLT-19, FLT-21, FLT-22, FLT-23 and FLT-26 implement it.

## Selection payload

`backend/src/modules/flights/flight-booking-integration.ts` defines the TypeScript types:

```ts
interface FlightSegmentSelection { flightId: string; cabinId: string }

type FlightTripSelection =
  | { tripType: 'one-way';    outbound: FlightSegmentSelection; passengers: number }
  | { tripType: 'round-trip'; outbound: FlightSegmentSelection; return: FlightSegmentSelection; passengers: number };
```

- `outbound` is taken from `outbound.items[i]` and `return` from `return.items[j]` of one round-trip search response. Each one is that option's `flightId` plus the `cabinId` of a listed cabin.
- `passengers` is the seat count for **each** segment. The same passengers travel on both segments.
- The two segments may use different cabin categories.

### Mapping onto `POST /api/flight-bookings` (FLT-19/21, PR #159)

The one-way request `{ flightId, cabinId, passengers[] }` stays valid, and its `flightId`/`cabinId` are the outbound segment. A round trip adds optional fields, for example:

```json
{
  "tripType": "round-trip",
  "flightId": "<outbound flightId>", "cabinId": "<outbound cabinId>",
  "returnFlightId": "<return flightId>", "returnCabinId": "<return cabinId>",
  "passengers": [ { "...": "one entry per passenger, used for both segments" } ]
}
```

The booking owners choose the final field names. The rules below apply whatever names are used.

## Rules

1. **One booking.** A round trip is one booking with **two flight segments**, **one payment** (one total amount covering both segments' cabin prices and extras) and **one booking reference**. It is never two bookings, and it is never shown as two independent purchases.
2. **Pairing is rechecked when booking.** The return flight must depart (UTC) after the outbound flight arrives: `isRoundTripCompatible(outbound, return)` from `backend/src/modules/flights/round-trip.ts`. Search results can be stale (an airline can reschedule a flight, FLT-05), so the booking request must recheck the pairing. Reject it if it fails.
3. **Seats are held together (FLT-22).** Call `FlightInventoryService.reserveSeats()` for both segments **in the same MongoDB transaction** as the booking insert. If either segment is not bookable (Cancelled, departed, inactive airline, or not enough seats), nothing is held. Each segment holds `passengers` seats in its own cabin.
4. **Confirmed together (FLT-23).** One successful payment calls `confirmHeldSeats()` for both segments in one transaction and issues one booking reference and e-ticket record covering both segments. Hold expiry releases both segments.
5. **Cancelled as a whole (FLT-26).** User cancellation applies to the whole round trip. One segment cannot be cancelled on its own through the normal user-cancellation flow.
6. **Refund uses the outbound segment's tier (FLT-09).** Snapshot the cancellation policy of the **outbound** flight's airline when the booking is made (`FlightCancellationPolicyService.snapshotForFlight(outboundFlightId)`). When the booking is cancelled, compute the refund with `evaluateForFlight(outboundFlightId, snapshot, cancelledAt)` and apply the percentage to the **whole booking total**.

## Booking-model changes for the owners (not made by FLT-12)

The minimal FLT-06 `FlightBooking` (and its FLT-19 extension in PR #159) stores a single `flightId`/`cabinId`/`seats`. To support round trips additively:

- Add `tripType` (`one-way` | `round-trip`, default `one-way`) and the return segment. Either use `returnFlightId`/`returnCabinId`, or a `segments: [{ direction: 'outbound' | 'return', flightId, cabinId }]` array that keeps `flightId`/`cabinId` as the outbound segment for existing readers. `seats` applies to each segment.
- Index the return flight as well (e.g. `{ returnFlightId: 1, status: 1 }` or `{ 'segments.flightId': 1, status: 1 }`). That way FLT-06 airline cancellation, FLT-05 schedule-change notifications (`listConfirmedBookings`), the FLT-11/12 expired-hold correction in search, and FLT-29 manifests find bookings by **either** segment.
- `FlightBookingCancellationService.handleFlightCancelled` (FLT-06) currently matches `flightId` only. It must also match round-trip bookings whose **return** segment is the cancelled flight, and release or refund the whole booking.
- Store the outbound cancellation-policy snapshot on the booking (rule 6).

## Not defined by the specification (owners to decide and document)

- **Airline cancels one segment's flight.** FLT-06 refunds 100% for an airline cancellation. Whether that cancels the whole round trip (the likely reading of "cancelled as a whole") or only that segment is not stated.
- Whether the two segments must be operated by the same airline. Search does not require it.
