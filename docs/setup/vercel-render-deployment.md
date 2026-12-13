# Vercel + Render deployment

WAYORA can keep its Next.js frontend on Vercel and NestJS API on Render. The browser must call the frontend's own `/api` origin so the API session cookies remain same-origin. Next.js rewrites those requests to the Render API; the browser does not connect directly to the Render hostname.

## Vercel environment variables

Set these for Production (and Preview if preview deployments should use the API):

| Key | Value | Type |
| --- | --- | --- |
| `NEXT_PUBLIC_SITE_URL` | The frontend origin, e.g. `https://wayora-nu.vercel.app` | Config |
| `NEXT_PUBLIC_API_URL` | The same frontend origin plus `/api`, e.g. `https://wayora-nu.vercel.app/api` | Config |
| `WAYORA_API_ORIGIN` | The backend origin only, e.g. `https://wayora-hqbj.onrender.com` | Config |

Do not add `/api` to `WAYORA_API_ORIGIN`. It is read by Next.js configuration on the server/build side and is not a browser credential. `NEXT_PUBLIC_API_URL` must point to Vercel, not directly to Render.

After changing the values, redeploy the Vercel project. The Vercel deployment must be built with `WAYORA_API_ORIGIN` set so it includes the `/api/:path*` rewrite.

## Render environment variables

Set `FRONTEND_URL` to the exact frontend origin, e.g. `https://wayora-nu.vercel.app`. Keep the backend in `NODE_ENV=production` and configure the other backend variables from `backend/.env.example` as private values in Render.

## Verify the deployment

1. Open `https://YOUR-FRONTEND-DOMAIN/api/health`. It should return the API health response, with the database connected.
2. Open `https://YOUR-FRONTEND-DOMAIN/icon.svg` to verify the WAYORA favicon.
3. Sign in, refresh the page, then sign out. In the browser Network panel, requests should go to the frontend domain under `/api/`; the login response should set the HTTP-only `Secure; SameSite=Strict` cookies.
4. Test an authenticated action such as opening `/account`.

The same-origin proxy lets the existing strict cookie policy work with Vercel and Render's default service hostnames. It does not change backend authorization or expose the Render API secret values to the browser.
