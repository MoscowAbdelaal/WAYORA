# M2-UI-02 — Flight search and airline flight management (frontend, #236)

Owner: Sokkary. Requirements: FLT-03, FLT-04, FLT-05, FLT-06, FLT-08, FLT-09, FLT-11, FLT-12, FLT-15, FLT-17, FLT-30, GEN-02–GEN-06, GEN-14, GEN-16, GEN-17, ACC-10, ACC-19.

## Routes and rendering strategy

| Route | Rendering | Why |
|---|---|---|
| `/flights/search` | Dynamic SSR (`connection()`, no-store fetch); client islands: search form, refinements panel, select buttons | Results depend on the address and on live seat counts, so each request renders fresh. The address is the whole search state, so results can be shared, refreshed and restored with Back (GEN-14). Airports are reference data and are cached for one hour. |
| `/flights/[id]` | Dynamic SSR, Server Component (only the select button is a Client Component) | Prices and remaining seats change with every booking. |
| `/flights/trip?outboundFlightId&returnFlightId` | Dynamic SSR, both flights fetched in parallel | Both round-trip segments (FLT-12(a), FLT-17). |
| `/flights/manage`, `/manage/new`, `/manage/[id]`, `/manage/policies` | `force-dynamic` route shell + Client Components that load data in the browser | The session is an httpOnly cookie that the browser sends to the API (ACC-19). Server Components in this app do not forward it, so moderator data is loaded client-side, like the #241 dashboard. The backend enforces role and ownership (GEN-13). |

## Search state in the address

`lib/flights/search-query.ts` uses the backend parameter names (`tripType`, `departureAirport`, `arrivalAirport`, `departureDate`, `returnDate`, `passengers`, `cabinType`, `minPrice`, `maxPrice`, `sort`, `order`, `page`, `returnPage`), plus `outboundFlightId`/`outboundCabinId` for the round-trip outbound choice.

- **New search** (form submit): keeps the refinements, resets the pages and drops the outbound choice.
- **Refinement change:** keeps the criteria and the outbound choice, and resets both pages. A cabin-class change also drops the outbound choice, because that cabin may no longer be listed.
- **Page change** on one leg keeps the other leg's page and the outbound choice.

## Round-trip pairing

The backend returns two independently paginated lists and the rule `return-departs-after-outbound-arrives`; it does not return pairs. The UI therefore works in two steps:

1. The traveler chooses an outbound flight and cabin, which are kept in the address.
2. Only return options whose UTC `departureTime` is later than the chosen outbound's UTC arrival can be selected. The arrival comes from `GET /api/flights/:id`, re-read on every render. The other returns are labelled "Not combinable".

If the chosen outbound has gone, its cabin is missing or it has too few seats, a stale-data message offers to choose again. The booking API still validates the pair.

## Hand-off to booking (#238)

`lib/flights/booking-handoff.ts` is the only place that defines the hand-off:

```
/flight-bookings/new?tripType=one-way|round-trip&flightId=&cabinId=[&returnFlightId=&returnCabinId=]
  &passengers=&departureAirport=&arrivalAirport=&departureDate=[&returnDate=]
```

- The ids are the `CreateFlightBookingDto` fields; the rest is search context.
- Guests are sent to `/login?returnTo=<that URL>` (ACC-10).
- This contract was proposed to the #238 owner. If #238 chooses another shape, only this file changes.

## Moderator screens (reusable from #241)

- `FlightList`, `CreateFlightForm`, `FlightEditor` and `AirlinePolicies` are exported from `features/flights/manage/`. The airline dashboard overview links to `/flights/manage` and `/flights/manage/policies`.
- The `FlightEditor` sections are:
  - schedule (FLT-05; airports editable before the first booking, notification warning before saving time changes);
  - cabins (FLT-05 price and seats, FLT-04 add category);
  - per-cabin extra-baggage override (FLT-08);
  - cancellation (FLT-06; confirmation dialog, `{ confirmCancellation: true }`).
- Non-Scheduled flights are read-only, with the reason shown (FLT-30).
- Error handling: `409` shows "The flight changed since you loaded it" with a refresh. `401` offers sign-in with a return path, `403` access denied, `404` not found.
- **Backend addition:** `GET /api/flights/mine` and `GET /api/flights/mine/:id` (see `docs/api/api-contracts.md` §3).

## Not supported (shown honestly, not faked)

- **FLT-12(b) passenger types.** Search takes one seat count and the booking API has no date of birth or type field, so the form shows "Passengers (seats)" and says separate adult/child/infant fares are not offered yet. The shared helper `passenger-type.ts` is waiting for the booking module (Azzazy).
- **FLT-05 airport boundary.** The schedule editor offers seeded-airport choices. A route change requires both airport-local times; the API remains authoritative and returns `409` once any booking exists.
- **FLT-17 status.** The details response has no `status` field. Only bookable flights are returned, so the page shows Scheduled and says why.
- **FLT-28 seat selection (bonus).** It belongs to the booking flow and is not part of these screens.
- **Prices** are entered and filtered in minor units (as the API takes them), with the formatted amount shown next to the field once the currency is known.
- **Tests** use Vitest and React Testing Library. There is no Playwright suite; end-to-end browser runs are left to #242.
