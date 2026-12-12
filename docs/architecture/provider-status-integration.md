# Administrator Provider Status Integration (ACC-15)

`PATCH /api/admin/providers/:type/:id/deactivate` and `reactivate` are administrator-only. `type` is `airline` or `hotel`. Both routes persist `status` as `Deactivated` or `Active`; records without a status are treated as `Active`. A deactivation leaves bookings untouched, notifies moderators assigned to the provider and users with active (`Pending Payment` or `Confirmed`) bookings against it, and writes an append-only administrator audit event. Reactivation only restores provider status and does not touch bookings or inventory.

Airline status is stored on the existing `airlines` record. Hotel status is the `status` field on the HTL-01 `hotels` profile (`Active` by default). HTL-01 does not accept status from create or edit requests.

## Verified consumers

- Flight search excludes flights whose airline is deactivated. Hotel search excludes deactivated hotels.
- Flight booking creation and hotel reservation creation recheck provider status and reject bookings for deactivated providers.
- Provider status changes do not update existing booking or reservation records; confirmed bookings remain available to their owners.
- Deactivation creates in-app notifications for the assigned provider moderators and users with `Pending Payment` or `Confirmed` bookings. This includes round trips where the deactivated airline operates either flight leg.
- Reactivation restores provider status without changing existing booking, reservation, or inventory records.

Administrator provider-status changes are recorded in `admin_audit_logs` and are available through the administrator-only, read-only `GET /api/admin/audit-logs` endpoint. See `docs/architecture/audit-logging.md` for the record fields, filters, retention, and fail-closed policy.
