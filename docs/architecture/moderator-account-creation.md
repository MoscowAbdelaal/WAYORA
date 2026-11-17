# Moderator Account Creation Integration (ACC-13)

`POST /api/admin/moderators` accepts the moderator name, email, role, provider ID, and administrator-selected temporary password. Only authenticated administrators may call it.

## Provider association

The user record has one `assignedProviderId` field. The submitted role selects the provider type: `Airline Moderator` IDs are checked against the existing `airlines` model, while `Hotel Moderator` IDs are checked in the `hotels` collection. The request has no separate hotel and airline fields, so it cannot assign both. The endpoint checks provider existence before creating the account.

HTL-01 stores hotel profiles in the `hotels` collection. The hotel check reads only `_id` from that collection, which matches the HTL-01 document id, so moderator creation does not depend on profile fields.

## Password and response handling

The administrator supplies a temporary password that satisfies the existing minimum length, letter, and digit rules. The service stores only the salted scrypt hash, marks the account active, and sets `mustChangePassword` to `true`. The existing access-token guard blocks ordinary protected routes for that session; the password-change endpoint remains available and clears the flag after successful verification and update.

The response includes the account ID, name, normalized email, role, status, assigned provider ID, and forced-change flag. It excludes the password and password hash. Unique-email index conflicts are returned as a field-level `409` on `email`.
