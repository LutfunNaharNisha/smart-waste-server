# EcoCycle API — Smart Waste Collection & Recycling (backend)

Express + TypeScript (modular), MongoDB/Mongoose, Better Auth (MongoDB adapter + JWT plugin),
Stripe payments, Google Gemini AI assistant, ImageBB uploads.

## Local development

```bash
cp .env.example .env        # fill MONGODB_URI (Atlas) + BETTER_AUTH_SECRET
npm install
npm run seed                # categories, service areas, recycling centres (idempotent)
npm run create-admin        # ADMIN_EMAIL / ADMIN_PASSWORD from .env -> first admin
npm run dev                 # http://localhost:5000
```

Health check: `GET /api/health`

## API overview

| Area | Endpoints |
| --- | --- |
| Auth (Better Auth) | `/api/auth/*` (sign-up, sign-in, Google, session, JWT plugin) |
| Bearer bridge | `GET /api/session/token` (cookie session → 1h JWT for `Authorization: Bearer`) |
| Catalog | `GET /api/categories`, `/api/areas`, `/api/recycling-centers` (+ admin CRUD) |
| Requests | `POST /api/requests`, list/detail, cancel, admin approve/reject/reassign, operator schedule/collect/recycling/complete |
| Payments | `POST /api/payments/initiate`, `POST /api/payments/verify`, `POST /api/payments/webhook` (Stripe) |
| Users | `/api/users/me`, admin operator CRUD (`/api/users/admin/operators`) |
| Dashboard | `/api/dashboard/customer|operator|admin` (MongoDB aggregations) |
| Misc | `/api/notifications`, `POST /api/ai/chat` (Gemini), `POST /api/uploads/imagebb`, `POST /api/setup/first-admin` |

Roles are server-controlled: public registration is always `CUSTOMER`. Only the admin
endpoint (or `npm run create-admin`) can create `OPERATOR`/`ADMIN` accounts.

## Deploy on Vercel (separate project, root = this folder)

`vercel.json` rewrites all traffic to `api/index.ts` (Express app export); local
`npm run dev` uses `src/server.ts` with `listen()`. No code change is needed between them.

Environment variables (Settings → Environment Variables → Production):

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | Atlas connection string (Network Access must allow `0.0.0.0/0`) |
| `MONGODB_DB_NAME` | `smart-waste` |
| `BETTER_AUTH_SECRET` | long random hex (see `.env.example`) |
| `BETTER_AUTH_URL` | **Frontend URL** in the default proxied setup, e.g. `https://smart-waste-client.vercel.app` |
| `CLIENT_URL` / `FRONTEND_URL` | Frontend URL (CORS + Stripe redirects) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | optional, enables Google login |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CURRENCY` | Stripe keys (test first); currency default `bdt` |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | optional; without a key the chat uses a built-in recycling guide |
| `IMAGEBB_API_KEY` | optional; without it uploads return a clear 503 and URL entry still works |
| `SETUP_SECRET`, `ADMIN_*` | first-admin bootstrap (see below) |

After deploying the frontend, update `CLIENT_URL`/`BETTER_AUTH_URL` to its real URL and redeploy this project.

### First admin in production

Either run locally against the same Atlas DB:

```bash
npm run seed && npm run create-admin
```

or (only while no admin exists, requires `SETUP_SECRET`):

```bash
curl -X POST https://<backend>/api/setup/first-admin \
  -H 'Content-Type: application/json' \
  -d '{"setupSecret":"...","name":"Admin","email":"admin@...","password":"..."}'
```

### Stripe webhook

Register `https://<backend>/api/payments/webhook` in the Stripe dashboard for
`checkout.session.completed`, and set `STRIPE_WEBHOOK_SECRET` accordingly.
The frontend success page also triggers server-side verification; payment is
only marked `PAID` after Stripe confirms it (amount + paid status checked server-side).

### Google OAuth redirect URI

With the default frontend proxy: `https://<frontend>/api/auth/callback/google`.

## Why login works live (not just locally)

The frontend proxies `/api/auth/*` and `/backend-api/*` to this backend
(Next.js middleware + rewrites), so auth cookies are first-party on the
frontend domain. The backend also sets `SameSite=None; Secure` cookies in
production and trusts all `*.vercel.app` origins for previews.
