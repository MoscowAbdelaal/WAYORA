# Platform Transaction Currency (PAY-04)

`PLATFORM_CURRENCY` is the single currency source for flight and hotel prices and for payment and refund amounts. It is intentionally separate from `preferredCurrency`, the distinct supported-currency list derived from `Countries.csv`, and itinerary budget conversion (ITN-18).

## Configuration and validation

- Set one three-letter code in `backend/.env` as `PLATFORM_CURRENCY`.
- `PlatformCurrencyService` is the shared API for modules that create or expose platform transaction amounts.
- Before returning a code, the service validates its format and confirms that at least one seeded `countries.currency` value matches it. A missing setting, malformed code, missing database/reference data, or unsupported code fails with `503 Service Unavailable` and an explicit configuration message.
- Currency codes in `Countries.csv` describe available references only. They do not authorize per-transaction currency selection or exchange-rate conversion.

## Amount representation

Use the shared `PlatformMoney` shape `{ value, currency }` for transaction amounts. The amount remains in the smallest unit used by the owning price contract; the currency must equal `PlatformCurrencyService.getCurrency()`. Never accept a transaction currency from the client.

Flight cabin records persist `currency` beside their integer `price`, and cabin API responses include that code. Existing cabin records without currency, or with a different code, fail closed with `503`; migrate the stored prices before setting/changing the platform currency. Changing `PLATFORM_CURRENCY` without migrating saved amounts would change their meaning.

Admin booking read adapters return `amount.currency`; the admin aggregation validates that it matches the configured code and fails closed on a mismatch. New hotel, flight-booking, payment, and refund modules must use `PlatformCurrencyService` when writing amounts, persist the selected code with each amount, and validate it before producing responses. Those feature modules are not present in this checkout, so their transactional writes cannot be wired here.

## Itinerary budgets

Itinerary budgets continue using their separately specified currencies and conversion behavior. They must not use `PlatformCurrencyService` to convert or rewrite flight/hotel booking prices, payments, or refunds.
