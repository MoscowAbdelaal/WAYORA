# ACC-14 Administrator Account Listing Audit

**Official requirement:** Administrators can view all accounts in pages and search by name or email, with role and status filters. Each row includes name, email, role, status, and registration date.

## Evidence

- `backend/src/modules/admin/admin-accounts.controller.ts` exposes an Administrator-only `GET /api/admin/accounts` route and documents query parameters and response fields in Swagger.
- `backend/src/modules/admin/dto/list-accounts-query.dto.ts` validates search length, role/status enums, page, and bounded page size.
- `backend/src/modules/admin/admin-accounts.service.ts` combines case-insensitive literal name/email search with role/status filters, paginates newest accounts first, and selects only the fields required by the administrator UI. Legacy documents without a status are returned as `Active`, consistent with the account lifecycle's legacy behavior.
- `frontend/src/features/dashboard/admin-records.tsx` displays account name/email, role, status, and registration date; the dashboard filter controls send search, role, status, and page values to the API.
- `backend/test/admin-accounts.e2e-spec.ts` verifies administrator authorization and invalid query handling.

## Verification

- Backend account-list service and DTO suites: 2 suites, 20 tests passed; the regression case verifies a legacy account without stored status is returned as Active.
- Backend account-list e2e suite: 1 suite, 6 tests passed.
- Frontend administrator dashboard suite: 1 file, 56 tests passed.
- Backend lint and Nest build passed.

## Outcome

ACC-14 is implemented and verified. The missing status edge case for older records is fixed.
