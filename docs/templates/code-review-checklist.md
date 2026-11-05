# Code Review Checklist — WAYORA

Every pull request into `develop` must be reviewed by the Team Leader (Moscow) and relevant peer owners before merging.

## 1. Correctness & Requirements
- [ ] Matches the exact requirement statement and acceptance criteria in `Final_ SP1_Reviewed_Requirements.xlsx`.
- [ ] Edge cases handled (e.g., negative values, missing parameters, concurrent calls).
- [ ] No regression of previously passing tests or existing endpoints.

## 2. Security & Data Protection
- [ ] **No credentials or secrets**: `.env` files, API keys, or connection strings are NOT in the diff.
- [ ] **Backend Authorization**: Role guards and ownership restrictions are enforced on the backend service/controller.
- [ ] **No client-side security shortcuts**: The backend does not trust unverified claims from the frontend.
- [ ] **Cookie Security**: Auth tokens use `httpOnly`, `Secure`, `SameSite` cookies (ACC-19).

## 3. Architecture & Separation of Concerns
- [ ] HTTP concerns stay in controllers; domain logic and transactions stay in services.
- [ ] DTOs validate incoming payloads using `class-validator` and `class-transformer`.
- [ ] No monolithic code or unneeded external packages introduced.
- [ ] Follows shared entity contracts agreed upon in `docs/architecture/` and `docs/api/`.

## 4. Testing & Verification
- [ ] Unit tests cover new service methods and edge cases.
- [ ] Lint checks pass without warnings.
- [ ] Endpoint is visible and functional in Swagger UI (`/api/docs`).

## 5. Documentation & AI Attribution
- [ ] If Generative AI was used, a timestamped entry was appended to `AI.Prompts/<StudentName>.txt`.
- [ ] The author can explain every line of code submitted.

