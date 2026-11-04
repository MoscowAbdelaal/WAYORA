### 1. Related Requirement & Issue
- **Requirement ID(s)**: (e.g. `FLT-11`, `ACC-01`)
- **Fixes Issue**: closes #
- **Author**: (Student Name)

### 2. Summary of Changes
<!-- What does this PR do? Focus on rationale, contracts, and design decisions -->

### 3. Changes Introduced
- [ ] Backend API / Service / Schema
- [ ] Frontend Component / Page / Integration
- [ ] Documentation / Contracts
- [ ] Configuration / Tests

### 4. Verification & Testing Evidence
<!-- How was this change tested? Paste command output or screenshot -->
- [ ] Backend unit tests passed (`npm test` in `backend`)
- [ ] Backend linting passed (`npm run lint` in `backend`)
- [ ] Frontend linting and build passed (`npm run lint` && `npm run build` in `frontend`)
- [ ] Tested via Swagger UI or UI workflow:
```text
<!-- Paste evidence here -->
```

### 5. Test Scenarios & Results
<!-- List the scenarios exercised for this change, including successful and rejected/edge cases. For each, record the setup or input, expected result, observed result, and pass/fail status. -->
| Scenario | Setup / Input | Expected Result | Observed Result | Status |
| --- | --- | --- | --- | --- |
| Example: invalid email | `email: not-an-email` | Request is rejected with an email validation error | <!-- Record actual result --> | <!-- Pass / Fail --> |

### 6. Security & Collaboration Checklist
- [ ] No secrets, passwords, or actual `.env` files are included in this PR
- [ ] Enforces role-based authorization and ownership checks on the backend
- [ ] Input data is validated using class-validator DTOs
- [ ] Updated `AI.Prompts/<YourName>.txt` if any Generative AI tool was used
- [ ] Merging into `develop` (never directly into `main`)

### 7. Reviewer Sign-off
- [ ] Team Leader (Moscow) Review & Approval

