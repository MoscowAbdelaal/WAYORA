# GEN-07: Administrative audit log

## Requirement

Record administrative suspensions and deletions with actor, action, affected target, and timestamp; restrict audit access and preserve records independently of target state.

## Revalidation finding

The repository already has an append-only `admin_audit_logs` collection, an administrator-only paginated read endpoint, and audit calls for account suspension/reactivation, provider deactivation/reactivation, content hide/delete, and report dismissal. The architecture note incorrectly claimed there was no content deletion module. It also did not describe the actual persistence-failure behavior. Account, provider, and content services used optional audit dependencies and could silently mutate state without logging if module wiring omitted the service. Report dismissal attempted the audit insert before its conditional status update, so a concurrent resolution failure could leave a false dismissal record.

## Change

- Fail with `503` before the account/provider/content mutation if the audit service is not configured.
- Keep audit records after successful target writes, and record report dismissal only after the conditional report update succeeds.
- Add regression tests for unconfigured auditing, successful content deletion recording, failed concurrent dismissal, and admin-only audit reads.
- Correct the architecture documentation and document the error policy.

## Verification

- Backend full suite: 117 suites, 1,395 tests passed.
- Backend lint: passed.
- Backend build: passed.
- Tests use service/controller unit tests; no live admin dashboard audit browsing was performed.

## Persistence limitation

Target writes and audit inserts are separate operations, not one MongoDB transaction. If the target write succeeds and the later audit insert fails, the endpoint returns `503` but the target change may already be committed. The operator must inspect target state and audit history before retrying. This behavior is now documented; transactional atomicity remains a follow-up gap.

## Files

- `backend/src/modules/admin/admin-accounts.service.ts`
- `backend/src/modules/admin/admin-accounts.service.spec.ts`
- `backend/src/modules/admin/admin-provider-status.service.ts`
- `backend/src/modules/admin/admin-provider-status.service.spec.ts`
- `backend/src/modules/admin/admin-content-moderation.service.ts`
- `backend/src/modules/admin/admin-content-moderation.service.spec.ts`
- `backend/src/modules/admin/admin-audit-log.controller.spec.ts`
- `backend/src/modules/reports/reports.service.ts`
- `backend/src/modules/reports/reports.service.spec.ts`
- `docs/architecture/audit-logging.md`
- `docs/requirements-validation/wayora-requirements-validation.canvas.tsx`
- `docs/testing/gen-07-admin-audit-log-audit.md`
