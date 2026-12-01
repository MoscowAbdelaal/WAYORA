# Guest Login Return Flow (ACC-10)

The frontend should preserve a guest's current application route in the login form's `returnTo` field when a restricted action requires authentication. The backend accepts that field on `POST /api/auth/login`, validates it against the application route allowlist, and echoes it only after credentials succeed. The frontend can then navigate to the returned route and retry the original action using the authenticated cookie session.

The backend never performs the action on behalf of the login request. Booking, reviewing, posting, and other protected operations must continue to use their own authentication and authorization guards. A failed login therefore cannot execute a pending action.

`returnTo` must be a same-application relative route. External URLs, protocol-relative URLs, API routes, control characters, and routes outside the known application areas are rejected with `400`; this prevents an open redirect. The current allowlist covers the documented flight, hotel, booking, review, post, itinerary, login, register, and root routes. When a new frontend route becomes resumable, add it to `return-to.util.ts` and its tests.

The current `develop` branch contains the backend authentication/session architecture but does not yet contain frontend login, booking, review, or post pages. This implementation provides the backend handoff contract and security boundary for those feature owners to consume.
