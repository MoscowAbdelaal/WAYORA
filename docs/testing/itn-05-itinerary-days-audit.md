# ITN-05 Itinerary Days Audit

## Requirement

Users can add days and edit each day's canonical city and notes. Day numbers are sequential, dates derive from the itinerary start date, and itineraries contain at most 60 days.

## Implementation reviewed

- The service requires a canonical seeded `city_id` and verifies that its country reference exists before inserting or changing a day.
- Day numbers and UTC dates are derived from the persisted day order and itinerary start date; clients cannot write the derived fields.
- The service checks the maximum before append, the atomic update predicate protects against concurrent appends, and the schema independently caps days at 60.
- Day operations are owner-scoped.

## Verification

- `src/itineraries/itinerary-days.integration.spec.ts`: 12/12 passed, covering canonical city references, append/edit, derived day order and dates, ownership, and day limit including concurrent append behavior.
- `test/itineraries.e2e-spec.ts`: 54/54 passed.
- Backend lint and build passed.

## Outcome

ITN-05 is implemented and verified. No code gap was found.
