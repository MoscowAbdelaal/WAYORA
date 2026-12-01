# WAYORA frontend

The WAYORA frontend is a Next.js App Router application. The project root README contains the full-stack setup; this file covers frontend-specific configuration and checks.

## Local setup

Use Node.js 24 (the CI runtime) and npm. From the repository root:

```sh
cp frontend/.env.example frontend/.env.local
cd frontend
npm ci
npm run dev
```

Open `http://localhost:3000`. The default API URL is `http://localhost:4000/api`. Start the backend separately and configure its `backend/.env` from `backend/.env.example`. Authentication and booking flows require a working backend and database; Stripe checkout additionally requires matching Stripe test keys in the backend and frontend environment files.

`NEXT_PUBLIC_API_URL` is the browser-visible API origin and must include the API prefix. `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` must be a Stripe test publishable key for checkout; leave it blank for non-payment frontend work. Never put a secret key in this file.

## Checks

```sh
npm test
npm run lint
npm run build
```

The test runner uses Vitest with jsdom. The production build also runs the TypeScript check.
