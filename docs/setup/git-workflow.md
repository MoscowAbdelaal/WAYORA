# Git & GitHub Development Workflow — WAYORA

This guide describes our team Git branching strategy, commit conventions, and pull request regulations.

---

## 1. Branch Strategy

```
main (stable milestone releases only)
  ▲
develop (shared integration branch — default branch for PRs)
  ▲
feature/<requirement-id>-<short-description>
fix/<requirement-id>-<short-description>
docs/<short-description>
```

> [!WARNING]
> **NEVER push or commit directly to `main` or `develop`.**
> All code must be developed on a dedicated short-lived feature branch and merged into `develop` through a reviewed Pull Request.

---

## 2. Step-by-Step Feature Workflow

### Step 1: Synchronize your local `develop` branch
Before starting any new task, ensure your local code is up to date:
```bash
git checkout develop
git pull origin develop
```

### Step 2: Create a new feature branch
Name your branch following the convention: `feature/<requirement-id>-<short-description>`:
```bash
# Example for Sokkary working on flight search
git checkout -b feature/FLT-11-flight-search

# Example for Azzazy working on seat holds
git checkout -b feature/FLT-22-seat-hold

# Example for Abu Arab working on room management
git checkout -b feature/HTL-03-room-crud
```

### Step 3: Implement your feature & write automated tests
- Implement business logic in services and endpoints in controllers.
- Write unit tests for new methods.
- Document endpoints in Swagger.

### Step 4: Run local quality checks
Before committing, verify that all checks pass:
```bash
# In backend
cd backend
npm run lint
npm test
npm run build

# In frontend
cd ../frontend
npm run lint
npm run build
```

### Step 5: Commit your changes
Use Conventional Commits with clear messages:
```bash
git add .
git commit -m "feat(flights): implement flight search with date and passenger filters (FLT-11)"
```
**Commit Message Types:**
- `feat(module)`: A new feature or endpoint
- `fix(module)`: A bug fix
- `refactor(module)`: Code refactoring without changing functionality
- `test(module)`: Adding or fixing tests
- `docs(module)`: Documentation updates

### Step 6: Push your branch to GitHub
```bash
git push -u origin feature/FLT-11-flight-search
```

### Step 7: Open a Pull Request targeting `develop`
1. Go to the repository on GitHub: `https://github.com/MoscowAbdelaal/WAYORA`
2. Click **New Pull Request**.
3. **Base branch**: `develop` (DO NOT select `main`).
4. **Compare branch**: your feature branch.
5. Fill out the Pull Request template:
   - Reference the requirement ID (`FLT-11`)
   - Describe what changed
   - Confirm test results
6. Request a review from the Team Leader (Moscow).

### Step 8: Update your AI Prompt Log
If you used an AI assistant (ChatGPT, Copilot, Claude, Gemini, etc.) during implementation:
1. Open `AI.Prompts/<YourName>.txt`
2. Append your timestamped entry following the template.
3. Commit and push the updated log.

---

## 3. Pull Request Review Regulations
- PRs must have at least one review and approval before merging.
- Any merge conflicts must be resolved with `develop`.
- No PR with failing CI checks or uncommitted secrets will be approved.

