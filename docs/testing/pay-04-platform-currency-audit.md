# PAY-04 platform currency audit

## Requirement

The official workbook requires all flight and hotel prices, payments, and refunds to use one platform currency.

## Findings and implementation

- `PlatformCurrencyService` validates the configured three-letter `PLATFORM_CURRENCY` against seeded country reference data and is the shared source for transaction currency.
- Flight cabin configuration and edits store the configured code. Flight search/details, booking pricing, payment start, fare-change payments, refunds, cancellation, and administrative booking reads reject mismatches.
- Hotel room creation stores the configured code. Hotel reservations reject room prices with a different code, and payments/refunds retain and validate the paid code.
- Review found that hotel room price edits preserved an existing stored currency and the hotel search/room reads could expose a legacy mismatched currency. Price edits now write the configured code together with the replacement price. Search, available-room, and moderator room-list reads fail closed if qualifying room inventory has a different currency. Non-price edits reject a mismatched room before changing it, avoiding a partial mutation reported as a failure.
- `docs/architecture/platform-currency.md` describes current implementation and migration expectations.

## Verification

Focused tests:

```bash
cd backend
npm test -- --runInBand src/modules/hotels/hotel-rooms.service.spec.ts src/modules/hotels/hotel-search.service.spec.ts src/modules/hotels/hotel-available-rooms.service.spec.ts src/common/currency/platform-currency.service.spec.ts
```

Result: 4 suites / 42 tests passed.

Repository-wide verification on this source:

- Backend lint/build passed; unit tests: 116 suites / 1,382 tests passed; e2e: 35 suites / 505 tests passed.
- Frontend lint passed; tests: 81 files / 537 tests passed; Webpack production build passed.

## Outcome

Implemented and verified. Stored legacy hotel prices in a different currency are not exposed through covered read paths; a moderator can correct the currency when explicitly replacing the room price. Before changing `PLATFORM_CURRENCY`, migrate saved prices and transaction references as described in the architecture document.
