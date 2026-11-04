# Moderator Account Creation Integration (ACC-13)

`POST /api/admin/moderators` accepts the moderator name, email, role, provider ID, and administrator-selected temporary password. Only authenticated administrators may call it.

## Provider association

The user record has one `assignedProviderId` field. The submitted role selects the provider type: `Airline Moderator` IDs are checked against the existing `airlines` model, while `Hotel Moderator` IDs are checked in the `hotels` collection. The request has no separate hotel and airline fields, so it cannot assign both. The endpoint checks provider existence before creating the account.

The current `develop` branch includes FLT-01 but has no Hotels module or hotel schema yet; HTL-01 (issue #30) is open. The hotel check therefore reads only `_id` from the conventional `hotels` collection and does not define or depend on hotel profile fields. When HTL-01 introduces the hotel model, its owner should confirm the collection name and replace this narrow lookup with the module's exported provider lookup if the collection contract differs.

## Password and response handling

The administrator supplies a temporary password that satisfies the existing minimum length, letter, and digit rules. The service stores only the salted scrypt hash, marks the account active, and sets `mustChangePassword` to `true`. The existing access-token guard blocks ordinary protected routes for that session; the password-change endpoint remains available and clears the flag after successful verification and update.

The response includes the account ID, name, normalized email, role, status, assigned provider ID, and forced-change flag. It excludes the password and password hash. Unique-email index conflicts are returned as a field-level `409` on `email`.
