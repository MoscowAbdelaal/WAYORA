# M2-UI-01 authentication and account frontend

The frontend uses the backend's cookie session contract. `AuthProvider` restores
the current user through `GET /api/auth/me`, and every API request already uses
`credentials: include`; no access token, refresh token, or password is read or
stored by JavaScript. `ProtectedRoute` redirects guests to `/login` with a safe
relative return route.

Implemented screens are `/register`, `/login`, and `/account`. Account management
uses the backend `/api/users/me` profile contract, `/api/auth/change-password`, and
the confirmed `DELETE /api/users/me` deactivation contract. Recoverable validation
errors keep form values, duplicate submissions are disabled while requests are in
flight, and a 401 session failure returns the user to login. Deactivation requires
an explicit checkbox and returns to the public home page after the backend clears
the cookies.

Email verification and password-reset UI are intentionally not included in this
feature's mandatory screens; they are bonus flows and must be added only as
dedicated pages against their existing backend contracts.
