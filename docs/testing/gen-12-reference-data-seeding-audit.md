# GEN-12 reference data seeding audit

## Requirement

At setup, seed airports, cities, countries, and supported currencies.

## Findings

- `npm run seed` loads the checked-in canonical CSV datasets and calls `seedReferenceData` before demo data creation.
- `Countries.csv` stores country code, country name, and currency code together. Supported currency codes are derived from those country records as a distinct normalized set; a separate currency collection or duplicated currency seed is not needed.
- `Cities.csv` and `Airports.csv` use canonical IDs. Airports reference a canonical city and country, and their IANA time zones are validated before any collection is written.
- The seeder creates unique indexes and upserts by canonical keys (`code`, `city_id`, `iata_code`); repeat runs do not create duplicates and restore drifted values from the checked-in source datasets.
- `docs/setup/local-development.md` documents `npm run seed` and the reference-data setup.

## Verification

```bash
cd backend
npm test -- --runInBand src/database/seeds/reference-data.seeder.spec.ts src/database/seeds/demo-data.seeder.spec.ts src/database/seeds/seed-safety.spec.ts
```

Result: 3 suites / 33 tests passed. Coverage includes exact persisted country and currency values, derived supported currencies, cities and airports, idempotency, drift repair, invalid references, and seed-target safety. The same local `develop` base passed backend lint/build, 116 unit suites / 1,382 tests, 35 e2e suites / 505 tests, frontend lint, 81 test files / 537 tests, and production build during PAY-04 verification; GEN-12 changes only strengthen existing seed assertions and add this evidence record.

## Outcome

Implemented and verified. No production implementation gap found.
