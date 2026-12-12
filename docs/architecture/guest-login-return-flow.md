# Guest Login Return Flow (ACC-10)

The frontend should preserve a guest's current application route in the login form's `returnTo` field when a restricted action requires authentication. The backend accepts that field on `POST /api/auth/login`, validates it against the application route allowlist, and echoes it only after credentials succeed. The frontend can then navigate to the returned route and retry the original action using the authenticated cookie session.

The backend never performs the action on behalf of the login request. Booking, reviewing, posting, and other protected operations must continue to use their own authentication and authorization guards. A failed login therefore cannot execute a pending action.

`returnTo` must be a same-application relative route. External URLs, protocol-relative URLs, API routes, control characters, and routes outside the known application areas are rejected with `400`; this prevents an open redirect. The current allowlist covers the documented flight, hotel, booking, review, post, itinerary, login, register, and root routes. When a new frontend route becomes resumable, add it to `return-to.util.ts` and its tests.

The frontend uses two return hints according to the flow. Booking handoffs use the backend-validated `returnTo` field; login resumes that route only after successful credentials. Other frontend navigation, including account routes and blog interactions, uses `next`, which the frontend validates against a concrete route allowlist before navigating. Neither value is stored in browser storage. Invalid destinations fall back to the authenticated user's role home.

`ProtectedRoute` sends guests to login with their current route and query string. Flight and hotel booking handoffs preserve their booking parameters, while blog comment/report actions preserve the post route and relevant anchor. After login the user returns to that route and can retry the action; the login endpoint itself never executes a booking, review, or post operation. Backend protected endpoints independently enforce their authentication and authorization guards.

The frontend return allowlist is maintained in `frontend/src/lib/config/route-access.ts`; the backend booking return allowlist is maintained in `backend/src/modules/auth/return-to.util.ts`. Update the relevant tests when adding a resumable route. Open redirects, protocol-relative values, API routes, control characters, encoded path separators, and unknown frontend routes are rejected.
