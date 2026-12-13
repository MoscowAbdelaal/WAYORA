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

Revalidated on current `develop` (2026-12-12): 3 suites / 33 tests passed. Coverage includes exact persisted country and currency values, derived supported currencies, cities and airports, idempotency, drift repair, invalid references, and seed-target safety. Backend lint/build passed. The full backend unit suite on the same source snapshot passed (118 suites / 1,401 tests), as did the full frontend suite (83 files / 567 tests), frontend lint, and Webpack production build. The seed was not run against a configured developer database; these tests use disposable in-memory MongoDB instances.

## Outcome

Implemented and verified. No production implementation gap found.
