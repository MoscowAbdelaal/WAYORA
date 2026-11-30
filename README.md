# WAYORA — Travel Planning & Booking Platform

> **Software Project I — Winter 2026**  
> **German International University (GIU)**  
> **Team Leader**: Moscow

WAYORA is an integrated, full-stack travel platform bringing together flight booking, hotel reservations, day-by-day itinerary planning, currency-converted budgeting, and travel blogging under a unified role-based access system.

---

## 1. Technology Stack
- **Frontend**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4
- **Backend**: NestJS v12, Node.js v24, TypeScript, Express, Swagger / OpenAPI
- **Database**: MongoDB Atlas (shared team cluster) via Mongoose
- **Payments**: Stripe Test Mode (PaymentIntents + Webhooks)
- **Currency Conversion**: FXRatesAPI (cached server-side)
- **CI / Testing**: GitHub Actions, Jest (unit + e2e), Oxlint, ESLint

---

## 2. Team Structure & Responsibilities

| Member | Primary Ownership | Key Requirement IDs |
| :--- | :--- | :--- |
| **Moscow** (Team Leader) | Architecture, Backend Integration, Auth/RBAC, Administration, PR Reviews | `ACC-01` to `ACC-19`, `GEN-07`, `GEN-10` |
| **Sarah** | Frontend Foundation, Shared UI Components, Central API Client, Navigation | `GEN-02` to `GEN-05`, `GEN-14` to `GEN-17` |
| **Sokkary** | Flight Management, Airlines, Airports, Cabin Pricing, Cancellation Tiers | `FLT-01` to `FLT-17`, `FLT-29`, `FLT-30` |
| **Azzazy** | Flight Booking Lifecycle, Atomic Seat Holds, E-Tickets, Manifest Export | `FLT-19` to `FLT-26` |
| **Abu Arab** | Hotel Management, Rooms, Date Ranges, Availability, Guest Reviews | `HTL-01` to `HTL-24` |
| **Mesbah** | Stripe Payments, Webhooks, Policy Verification, Automated Refunds | `PAY-01` to `PAY-04` |
| **Maleeka** | Itineraries, Ordered Days, Activities, Budgeting, FXRatesAPI, Clones | `ITN-01` to `ITN-26` |
| **Ritaj** | Blog Posts, Comments, Likes, Tags, Content Reports, Author Pages | `BLG-01` to `BLG-12`, `GEN-09` |

---

## 3. Project Milestones & Evaluation
- **Milestone 1 — Backend & API**: **20 November 2026** (Evaluated via Swagger UI)
- **Milestone 2 — Frontend & Final Integration**: **11 December 2026** (Complete integrated web application)

---

## 4. Repository Structure
```
WAYORA/
├── backend/                   # NestJS API application
│   ├── src/
│   │   ├── common/            # Shared filters, guards, interceptors, DTOs
│   │   ├── config/            # Centralized environment schema
│   │   ├── database/          # MongoDB Atlas Mongoose connection
│   │   ├── modules/           # Feature modules (auth, flights, hotels, etc.)
│   │   ├── app.controller.ts  # Root & health endpoints
│   │   ├── app.module.ts      # Root NestJS module
│   │   └── main.ts            # Bootstrap, Swagger, CORS, ValidationPipe
│   ├── test/                  # E2E integration test suite
│   ├── .env.example           # Backend environment variable template
│   └── package.json           # Backend scripts and dependencies
├── frontend/                  # Next.js web application
│   ├── src/
│   │   ├── app/               # App Router pages and layouts
│   │   ├── components/        # Reusable UI & shared widgets
│   │   ├── lib/api/           # Centralized API client (credentials: include)
│   │   └── types/             # Shared API & frontend TypeScript types
│   ├── .env.example           # Frontend environment variable template
│   └── package.json           # Frontend scripts and dependencies
├── docs/                      # Team specifications and guides
│   ├── architecture/          # System architecture, conventions, database rules
│   ├── api/                   # API conventions and complete endpoint contracts
│   ├── setup/                 # Local development & Git workflow guides
│   └── decisions/             # Architecture Decision Records (ADRs)
├── AI.Prompts/                # Mandatory per-member AI prompt documentation logs
│   ├── Moscow.txt
│   ├── Sarah.txt
│   ├── Sokkary.txt
│   ├── Azzazy.txt
│   ├── Abu Arab.txt
│   ├── Mesbah.txt
│   ├── Maleeka.txt
│   └── Ritaj.txt
├── .github/                   # GitHub Actions CI & Issue/PR templates
├── .gitignore                 # Repository secret & artifact exclusions
├── .env.example               # Root configuration reference
└── README.md                  # This file
```

---

## 5. Quick Start — Local Development

### Prerequisites
- Node.js `v24.x` (or `v20+` LTS)
- npm `v10+` or `v11+`
- Git

### Step 1: Clone and Checkout Develop
```bash
git clone https://github.com/MoscowAbdelaal/WAYORA.git
cd WAYORA
git checkout develop
```

### Step 2: Configure Environment Files
```bash
# Backend configuration
cp backend/.env.example backend/.env
# Edit backend/.env and paste the shared MONGODB_URI provided by Moscow

# Frontend configuration
cp frontend/.env.example frontend/.env.local
```

### Step 3: Run the Backend
```bash
cd backend
npm install
npm run start:dev
```
- API Base URL: [http://localhost:4000/api](http://localhost:4000/api)
- Health Endpoint: [http://localhost:4000/api/health](http://localhost:4000/api/health)
- Swagger Documentation: [http://localhost:4000/api/docs](http://localhost:4000/api/docs)

### Step 4: Run the Frontend
In a second terminal window:
```bash
cd frontend
npm install
npm run dev
```
- Open [http://localhost:3000](http://localhost:3000)

---

## 6. Verification & Automated Quality Checks

The current M2 integration checkpoint, evidence log, and pending manual test matrix are in [docs/testing/m2-ui-08-integration-readiness.md](docs/testing/m2-ui-08-integration-readiness.md).

### Backend Checks
```bash
cd backend
npm run lint         # Runs Oxlint (fast static analysis)
npm test             # Runs Jest unit tests
npm run test:cov     # Runs tests with code coverage report
npm run build        # Runs NestJS production TypeScript build
```

### Frontend Checks
```bash
cd frontend
npm run lint         # Runs ESLint checks
npm run build        # Runs Next.js production build
```

---

## 7. Git Branching & Contribution Workflow
1. Never develop on `main` or directly on `develop`.
2. Sync latest `develop`: `git checkout develop && git pull origin develop`.
3. Create a feature branch: `git checkout -b feature/<requirement-id>-<description>`.
4. Implement your feature, write tests, and document in Swagger.
5. Verify local checks pass (`npm test`, `npm run lint`, `npm run build`).
6. Push and open a Pull Request targeting `develop`.
7. Obtain review from Moscow (Team Leader) before merging.

Detailed guide: [docs/setup/git-workflow.md](file:///Users/moscow/University%20CMS/Semester%205/Software%20Project%20I/Project/WAYORA/docs/setup/git-workflow.md).

---

## 8. Mandatory AI Prompt Logging
Per course policy, any use of Generative AI (ChatGPT, Claude, Gemini, Copilot) for code, design, or debugging must be transparently recorded:
- Open your personal log in `AI.Prompts/<YourName>.txt`.
- Append each prompt with the date, tool name, requirement ID, prompt, and how the output was used.
- Commit your prompt log alongside your feature branch.

---

## 9. Current Implementation Status & External Prerequisites

### Verified Working Foundation
- [x] NestJS v12 backend boots cleanly on port 4000 with global prefix `/api`.
- [x] Global `ValidationPipe` (with transformation and strict property whitelisting).
- [x] Global `HttpExceptionFilter` for uniform API error responses.
- [x] Swagger UI active at `/api/docs`.
- [x] Health check endpoint at `/api/health`.
- [x] Next.js 16 frontend boots cleanly on port 3000 with centralized `apiClient`.
- [x] Shared UI foundation (Button, Card, Spinner, EmptyState, StatusBadge).
- [x] GitHub Actions CI workflow for backend and frontend.
- [x] Per-member `AI.Prompts/` logs.

### Pending External Setup / Credentials Needed
- **MongoDB Atlas URI**: Needs to be supplied in `backend/.env` by Moscow to establish the live database connection.
- **Stripe Test Mode Secret**: Needed by Mesbah for payment intent creation.
- **FXRatesAPI Key**: Needed by Maleeka for daily currency rate sync.
