# Administrative Audit Logging (GEN-07)

Administrative account-status and provider-status changes are recorded in the append-only `admin_audit_logs` collection after the underlying write succeeds. Each record stores only the administrator actor ID, action, target type, target ID, and generated `occurredAt` timestamp. Passwords, tokens, payment data, and mutable resource snapshots are never logged.

`GET /api/admin/audit-logs` is read-only and restricted to administrators. It supports optional `action` and `targetType` filters plus bounded pagination (`page`, `limit`, maximum 100). Ordinary users and moderators receive `403`, and no update or delete endpoint exists for audit records.

Audit persistence is fail-closed: if the database is unavailable, the administrative operation returns `503` rather than claiming success without an audit record. Failed business-rule or persistence writes do not call the audit recorder. Records are retained independently of the affected account or provider and are not deleted when that resource changes state.

The current backend has no administrator content/resource deletion module. When a covered deletion operation is introduced, it must call `AdminAuditLogService.record` after a successful deletion and add a corresponding `AdminAuditAction`; no deletion action is invented here.
