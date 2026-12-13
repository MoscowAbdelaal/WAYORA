# ACC-09 Profile Editing Audit

**Official requirement:** Any logged-in user can edit their name, phone number, and preferred currency, and changes are saved only when all submitted fields pass validation.

## Evidence

- `backend/src/modules/users/user-profile.controller.ts` protects `/api/users/me` with `AccessTokenGuard`; GET and PATCH use the authenticated subject ID, so callers cannot choose another account.
- `backend/src/modules/users/dto/update-profile.dto.ts` trims names and phone numbers, normalizes currency to uppercase, rejects blank names, invalid international phone numbers, malformed currency codes, and null currency values.
- `backend/src/main.ts` configures a strict transforming `ValidationPipe` with `whitelist` and `forbidNonWhitelisted`, so protected or unknown fields are rejected.
- `backend/src/modules/users/user-profile.service.ts` updates only `name`, `phoneNumber`, and `preferredCurrency`. Currency must also exist in seeded `Countries` reference data. A failed field or missing reference data prevents the profile write.
- `frontend/src/app/account/page.tsx` provides the edit form, supported-currency picker, save/cancel states, field-level API errors, and refreshes the current auth profile after success.

## Verification

- `backend/src/modules/users/dto/update-profile.dto.spec.ts`: valid normalization and invalid field cases.
- `backend/src/modules/users/user-profile.service.spec.ts`: authenticated profile projection, permitted-field updates, unsupported currency rejection, reference-data failures, empty updates, and missing profile.
- `backend/test/users.e2e-spec.ts`: unauthenticated request rejection, successful authenticated read/update, protected-field rejection, and multiple invalid fields rejected before the update service is called.
- `frontend/src/app/account/page.test.tsx`: successful profile update, backend field-error display without replacing saved profile, and blank-name prevention (3/3 passed).

## Outcome

ACC-09 is implemented and verified. No backend implementation change was needed in this revalidation; focused tests were added for the account page's user-visible save and validation behavior.
