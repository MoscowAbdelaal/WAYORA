# Administrator Provider Status Integration (ACC-15)

`PATCH /api/admin/providers/:type/:id/deactivate` and `reactivate` are administrator-only. `type` is `airline` or `hotel`. Both routes persist `status` as `Deactivated` or `Active`; records without a status are treated as `Active`. A deactivation leaves bookings untouched, notifies the provider's assigned moderator accounts, and writes an append-only administrator audit event. Reactivation only restores provider status and does not touch bookings or inventory.

Airline status is stored on the existing `airlines` record. Hotel status is the `status` field on the HTL-01 `hotels` profile (`Active` by default). HTL-01 does not accept status from create or edit requests.

## Required consumers

Hotel search, flight search, flight booking, and hotel reservation are separate requirements. When those modules are added, they must:
Flight search (FLT-11) already excludes flights of `Deactivated` airlines (see `docs/architecture/flight-search-integration.md`). The current `develop` branch has no Hotels module, flight booking, or hotel reservation module, so the status endpoints cannot yet hide hotel listings or reject new provider bookings. When those modules are added, they must:

- Exclude providers whose `status` is `Deactivated` from search and public listing results.
- Check provider status again when a new booking is created or confirmed, and reject new bookings for deactivated providers.
- Preserve existing `Confirmed` bookings on deactivation and reactivation.
- Notify affected booking users when the booking modules can identify them. The current implementation can notify only moderators assigned through `User.assignedProviderId`.

Administrator provider-status changes are recorded in `admin_audit_logs` and are available through the administrator-only, read-only `GET /api/admin/audit-logs` endpoint. See `docs/architecture/audit-logging.md` for the record fields, filters, retention, and fail-closed policy.
