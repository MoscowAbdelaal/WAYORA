# ACC-07 Password Recovery: UI Test Instructions

These steps are for manual verification of the public password-recovery flow. The initial post-merge GitHub run exposed an ambiguous validation assertion and a backend unit-test heap limit. Both were corrected in PR #316; GitHub CI passed and the PR merged. Moscow reported the valid password-reset UI test passed on 2026-12-13 (QA-1437). The detailed step results were not supplied, so the edge-case checks below remain available for follow-up.

## Before you start

1. Start MongoDB, the backend, and the frontend using the project's normal local setup.
2. Configure SMTP to deliver to the development test inbox (Mailpit, if available). The reset request intentionally shows the same confirmation for existing and unknown addresses.
3. Register a disposable traveller account with an inbox you can access. Keep its current password for the final sign-in check.
4. Open the frontend at its configured origin (normally `http://localhost:3000`).

## Request a reset link

1. Open `/login` while signed out.
2. Select **Forgot password?**.
3. Enter the disposable account's email and select **Email me a reset link**.
4. Confirm the page displays **Check your inbox** and says the same confirmation is used whether or not the account exists.
5. Repeat with an address that is not registered. Confirm the visible confirmation is identical; it must not reveal whether the account exists.
6. Submit a malformed address such as `not-an-email`. Confirm an inline validation message appears and no success state is shown.
7. Temporarily stop the backend or email delivery dependency and submit again. Confirm a temporary-unavailable message appears, with no stack trace or secret.

## Complete a valid reset

1. Open the development test inbox and find the reset email for the disposable account.
2. Click the link exactly as sent. Do not manually edit its URL.
3. Confirm the reset form opens and the URL no longer contains the token after the page loads. The token must not appear in page text or errors.
4. Submit a password shorter than 8 characters, or with no letter or digit. Confirm the password field displays an inline validation error and the form remains available.
5. Enter a valid new password that has at least 8 characters, a letter, and a digit. Enter a different value in confirmation and submit; confirm the mismatch appears inline and no reset is submitted.
6. Enter matching valid values and submit. Confirm a success message says the password changed and sessions were signed out.
7. Select **Continue to sign in**. Sign in with the new password and confirm success; sign out and verify the old password no longer works.

## Token lifecycle and recovery

1. Request another reset link for the disposable account. Before using it, request a second link. Confirm the newest link works; the older link must be rejected as invalid/expired/used.
2. After a successful reset, reopen the same email link. Confirm a single generic recovery message appears and offers **Request another reset link**. The token must not be shown.
3. To verify expiry through the UI, request a fresh link and leave it unused for more than 30 minutes before opening it. Confirm the same generic recovery message appears. This intentionally takes over 30 minutes; backend token-lifecycle tests were not run for this change.
4. If the account was signed in in another browser, confirm its next authenticated request is rejected after reset and it must sign in again.

## Failure checks

1. With the reset page open, temporarily make the backend unavailable and submit a valid form. Confirm a temporary service message appears, the page does not show backend internals, and retry remains possible.
2. Re-enable the backend and submit a fresh valid link to confirm recovery works.

Record the browser, environment, account role, and pass/fail result in the project QA tracker. Never paste reset links or tokens into chat or issue comments.
