# Local Development Setup Guide — WAYORA

Welcome to the WAYORA development team. Follow this step-by-step guide to configure and run the full stack on your machine.

---

## 1. Prerequisites
Ensure you have the following installed on your machine:
- **Node.js**: `v24.x` (or `v20+` LTS)
- **npm**: `v10+` or `v11+`
- **Git**: installed and configured with your name and GIU email

Verify versions in terminal:
```bash
node -v
npm -v
git --version
```

---

## 2. Clone Repository & Setup Branches
```bash
git clone https://github.com/MoscowAbdelaal/WAYORA.git
cd WAYORA

# Switch to the shared develop integration branch
git checkout develop
git pull origin develop
```

---

## 3. Backend Setup

### Step A: Install Dependencies
```bash
cd backend
npm install
```

### Step B: Configure Environment Variables
Copy the example environment file:
```bash
cp .env.example .env
```
Edit `backend/.env` with your editor:
- **`PORT`**: Set to `4000` (default)
- **`FRONTEND_URL`**: `http://localhost:3000`
- **`MONGODB_URI`**: Paste the shared MongoDB Atlas connection string obtained securely from Moscow (Team Leader).
- **`JWT_SECRET`**: Set a local random secret string (e.g. 32+ characters).

> [!CAUTION]
> Never commit `backend/.env` or share your Atlas connection string publicly.

The backend uses MongoDB transactions for booking, payment, and inventory changes. A standalone local `mongod` does not support these operations; use Atlas or run local MongoDB as a single-node replica set. For a local replica set, start MongoDB with `mongod --replSet rs0 --bind_ip localhost --port 27017`, then initialize it once with `mongosh --eval 'rs.initiate()'`. Set `MONGODB_URI` to `mongodb://127.0.0.1:27017/wayora?replicaSet=rs0&directConnection=true`. The `retryWrites=false` option does not enable transactions on a standalone server.

Configure the setup administrator in the same uncommitted `backend/.env` file:
```dotenv
ADMIN_NAME=WAYORA Administrator
ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=choose-a-secure-password-with-8-plus-characters-and-a-letter-and-digit
```
`ADMIN_EMAIL` and `ADMIN_PASSWORD` are required by `npm run seed`; `ADMIN_NAME` defaults to `WAYORA Administrator`. The seed creates an active administrator, stores only a salted `scrypt` hash, and safely leaves an existing administrator unchanged when rerun. If the configured email already belongs to a non-administrator, the seed stops instead of changing that account's role.

### SMTP test inbox (GEN-01-B)
Email delivery is optional for local development. To exercise it safely, configure the SMTP host and credentials in the uncommitted `backend/.env` file and set `SMTP_TEST_INBOX` to the test mailbox supplied by the SMTP provider. All notification and moderator invitation messages are redirected to that inbox while it is set; the temporary moderator password is included only in the invitation email and is never returned by the API. Leave `SMTP_HOST` empty to keep email disabled while in-app notifications continue to work.

Required settings are documented in `backend/.env.example`: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, and `SMTP_TEST_INBOX`. SMTP credentials and inbox addresses must not be committed.

### Step C: Seed Reference Data
Create the initial administrator and load the official Countries, Cities, Airports, and Attractions reference datasets (ACC-18, GEN-12, FLT-02):
```bash
npm run seed
```
The seed is idempotent: rerunning it upserts by canonical identifier (`code`, `city_id`, `iata_code`, `attraction_id`) and never creates duplicates. It validates every cross-dataset reference and IANA time zone before writing. Supported currency codes are derived from the `currency` values in `Countries.csv`; no separate currency list is maintained. Set `PLATFORM_CURRENCY` in `backend/.env` to one of those codes for flight/hotel prices and payment/refund transactions. This is independent of itinerary budget currency conversion. See `docs/architecture/airport-reference-integration.md` and `docs/architecture/platform-currency.md`.

### Step D: Start Backend Development Server
```bash
npm run start:dev
```
Verify the server starts:
- API Base URL: `http://localhost:4000/api`
- Health Check: `http://localhost:4000/api/health`
- Swagger UI Documentation: `http://localhost:4000/api/docs`

### Step E: Run Backend Automated Checks
In a new terminal:
```bash
cd backend
npm run lint       # Run oxlint checks
npm test           # Run unit tests
npm run build      # Verify TypeScript compilation
```

---

## 4. Frontend Setup

### Step A: Install Dependencies
In a new terminal window:
```bash
cd frontend
npm install
```

### Step B: Configure Environment Variables
Copy the example file:
```bash
cp .env.example .env.local
```
By default, `NEXT_PUBLIC_API_URL` is set to `http://localhost:4000/api`.
`NEXT_PUBLIC_SITE_URL` defaults to `http://localhost:3000` for local development. Set it to the deployed public HTTPS origin before a production build so canonical and social metadata use the production URL.

### Step C: Start Frontend Development Server
```bash
npm run dev
```
Open your browser at `http://localhost:3000`.

### Step D: Run Frontend Automated Checks
```bash
npm run lint       # Run ESLint
npm run build      # Verify Next.js Turbopack build
```

---

## 5. Running Both Applications
During active development, keep two terminal tabs open:
- **Terminal 1 (Backend)**: `cd backend && npm run start:dev` (runs on `http://localhost:4000`)
- **Terminal 2 (Frontend)**: `cd frontend && npm run dev` (runs on `http://localhost:3000`)

---

## 6. Common Troubleshooting

| Issue | Cause | Solution |
| :--- | :--- | :--- |
| `EADDRINUSE: port 4000` | Another process is using port 4000 | Kill the process or change `PORT` in `backend/.env` |
| `MongoServerSelectionError` | IP not whitelisted in Atlas or no internet | Ensure your current IP is whitelisted in Atlas by Moscow |
| `Transaction numbers are only allowed on a replica set member or mongos` | MongoDB is running as a standalone server | Use Atlas or configure local MongoDB as a single-node replica set as described above; do not remove transaction handling |
| `Failed to fetch from backend` | CORS or backend server down | Ensure backend is running and `FRONTEND_URL` in `.env` matches |
| `ESM / VM Modules error` | Node 24 ESM configuration | Run `npm test` using the configured npm scripts |
