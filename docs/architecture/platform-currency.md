# Platform Transaction Currency (PAY-04)

`PLATFORM_CURRENCY` is the single currency source for flight and hotel prices and for payment and refund amounts. It is intentionally separate from `preferredCurrency`, the distinct supported-currency list derived from `Countries.csv`, and itinerary budget conversion (ITN-18).

## Configuration and validation

- Set one three-letter code in `backend/.env` as `PLATFORM_CURRENCY`.
- `PlatformCurrencyService` is the shared API for modules that create or expose platform transaction amounts.
- Before returning a code, the service validates its format and confirms that at least one seeded `countries.currency` value matches it. A missing setting, malformed code, missing database/reference data, or unsupported code fails with `503 Service Unavailable` and an explicit configuration message.
- Currency codes in `Countries.csv` describe available references only. They do not authorize per-transaction currency selection or exchange-rate conversion.

## Amount representation

Use the shared `PlatformMoney` shape `{ value, currency }` for transaction amounts. The amount remains in the smallest unit used by the owning price contract; the currency must equal `PlatformCurrencyService.getCurrency()`. Never accept a transaction currency from the client.

Flight cabin records persist `currency` beside their integer `price`, and cabin API responses include that code. Flight search, details, cabin management, and booking fail closed with `503` when a stored cabin price differs from the configured code. Hotel rooms persist the code beside their nightly price; public search, available-room details, and moderator room reads also fail closed for mismatched saved prices. Updating a hotel room price writes the currently configured currency along with the new price, which lets a moderator repair a legacy mismatch. Migrate all existing prices before changing `PLATFORM_CURRENCY`; changing the setting without migrating saved amounts would change their meaning.

Flight bookings, hotel reservations, payments, fare changes, and refunds persist the currency with each transaction amount. Booking and payment creation uses the configured code and rejects inventory or records that do not match it. Refund and cancellation processing validate the original paid currency before creating a refund. Admin booking reads validate their returned amounts and fail closed on mismatches.

## Itinerary budgets

Itinerary budgets continue using their separately specified currencies and conversion behavior. They must not use `PlatformCurrencyService` to convert or rewrite flight/hotel booking prices, payments, or refunds.
