# ITN-18 Budget Currency Conversion Audit

## Requirement

Convert itinerary budget amounts to the registered user's preferred supported currency using a once-daily public exchange-rate snapshot stored in MongoDB. Show the rate date, fall back to the most recent complete cached rates when refresh fails, and leave booking prices unchanged.

## Finding

- `ExchangeRatesService` reads the supported currencies from seeded country reference data, requests rates over HTTPS from the configured FXRatesAPI endpoint, validates the response, and stores one daily snapshot. Provider keys and raw upstream errors are not returned or logged.
- When the daily refresh fails, the service selects the newest cached snapshot that contains every required currency pair. It does not repeatedly retry a failed refresh on the same day.
- `BudgetConversionService` converts source-currency totals using exact rational arithmetic and half-up rounding, returning the target currency, rate date, applied rates, daily totals, and stale-cache state. The itinerary editor displays these results. Booking/payment currency flows are not routed through this conversion service.
- Provider fetch and clock are injectable. The automated integration suite exercises successful fetch, cache reuse, malformed/error responses, and stale-rate fallback using a controlled mock provider.

## Verification

- `backend/src/itineraries/budget-conversion.service.spec.ts` and `backend/src/itineraries/budget-conversion.integration.spec.ts`: 33/33 passed.
- `frontend/src/features/itineraries/itinerary-editor-view.test.tsx`: 25/25 passed.
- Backend and frontend lint passed; backend build and frontend webpack production build passed.

## Outcome and remaining evidence

Implementation and deterministic behavior are verified. The tests do not make a live request to the configured public provider, so the real provider response and live outage-to-cache behavior remain unverified. Status remains **Conditional** pending a provider-backed run. No implementation gap was found in this review.
