# FLT-08 Extra Baggage Audit

**Official requirement:** An airline moderator can set a price greater than zero per extra bag and a maximum per-passenger extra-bag count of zero or greater. Each extra bag has the same maximum weight as the cabin's free baggage allowance.

## Evidence

- `backend/src/modules/airlines/dto/baggage-policy.dto.ts` and `extra-baggage-policy.schema.ts` enforce integer minor-unit price >= 1 and integer maximum count >= 0. Currency is assigned by the server from platform configuration.
- `backend/src/modules/airlines/airline-baggage-policy.service.ts` provides the assigned airline's default policy; `backend/src/modules/flights/flight-baggage.service.ts` supports a per-cabin override and resolving the effective policy. Clearing an override restores the default, or yields no extra bags if no default exists.
- Effective `maxWeightPerBagKg` is always the cabin's `maxBaggageWeightKg` from FLT-04. The policy does not store another weight value that could diverge.
- Moderator controls are available from `frontend/src/features/flights/manage/airline-policies.tsx` and `cabin-editor.tsx`.

## Verification

- `flight-baggage.service.spec.ts`: 1 suite, 15 tests passed.
- `extra-baggage.e2e-spec.ts`: 1 suite, 18 tests passed, including authorization, validation, default/override precedence, and missing rules.
- `airline-policies.test.tsx` and `flight-editor.test.tsx`: 2 files, 21 tests passed.
- Full verification previously passed on this implementation source: backend lint/build, 116 unit suites / 1,380 tests, 35 e2e suites / 503 tests; frontend lint/build and 81 test files / 535 tests.

## Outcome

FLT-08 is implemented and verified on local `develop`. No implementation gap found.
