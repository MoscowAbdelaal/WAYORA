# Administrative Audit Logging (GEN-07)

Administrative account suspension/reactivation, provider deactivation/reactivation, content hiding/deletion, and report dismissal are recorded in the append-only `admin_audit_logs` collection after the underlying write succeeds. Each record stores only the administrator actor ID, action, target type, target ID, and generated `occurredAt` timestamp. Passwords, tokens, payment data, and mutable resource snapshots are never logged. Content deletions performed by GEN-10 preserve the event even when the target comment or review is physically removed.

`GET /api/admin/audit-logs` is read-only and restricted to administrators. It supports optional `action` and `targetType` filters plus bounded pagination (`page`, `limit`, maximum 100). Ordinary users and moderators receive `403`, and no update or delete endpoint exists for audit records.

Audit logging is required for covered actions. If the audit service is not configured, the operation returns `503` before changing account, provider, or content state. Failed business-rule and target writes do not create audit records. The audit insert follows the target write; if the insert itself fails, the request returns `503`, but the target write may already have committed. Administrators must inspect both target state and the audit log before retrying such a request. This policy avoids claiming success when the audit could not be persisted and avoids creating a success record for a target write that failed. MongoDB transactions are not currently used for these cross-collection operations.

Audit records have no TTL index and are retained independently of the affected resource's current state. No endpoint permits ordinary users or moderators to read or modify them.
