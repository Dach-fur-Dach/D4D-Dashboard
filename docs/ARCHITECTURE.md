# D4D Portal: Architecture

> Source: concept architecture diagram (`d4d_portal_architecture.png`). Self-hosted Express API, Supabase Auth (JWT verified by the API), single Postgres database on Supabase. Updated 2026-11-09, see `docs/DECISIONS.md`.

## 1. Overview

```
Client Frontend (Next.js, pages only; roles: kunde, admin)
        │  HTTPS / JSON, CORS: portal domain only
        ▼
Backend (Node + Express, Supabase JWT, requireRole())  ── SQL ──▶  Postgres (Drizzle)
        │  └─ Redis (cache, queues) ◀── BullMQ worker (aggregation, PDFs, mail)
        ▲
        │  HTTPS / JSON, CORS: same origin
Admin Surface (/admin/*, role: admin, 2FA required)
```

Roles: `kunde` (landlord) and `admin`. One API. Authorization is enforced by `requireRole()` middleware, not by a separate identity server and not by Postgres RLS.

## 2. Components

### Client Frontend
- Next.js App Router
- Routes: `/uebersicht`, `/meine-daten` (Fragen & Antworten removed 2026-12-10, see `docs/DECISIONS.md`)
- Role: `kunde` (landlord)
- Auth: Supabase session

### Admin Surface
- Same Next.js app, routes under `/admin/*`, role-gated
- Role: `admin` (D4D staff)
- Auth: Supabase session + TOTP 2FA required
- Sees all projects with onboarding and payment status
- Can see fields hidden from customers: Vertragsstatus, contract and metering fields (Strompreismodell, Service-Modell, Messstellenbetreiber, Gateway), Interne Notiz. Kunden see only their journey step (1 to 6 with its label) and whether the portal is unlocked, see `docs/DECISIONS.md` 2026-11-20

### Backend (self-hosted)
- Node + Express routers mounted under `/api/v1` in `app.ts`, with `/api` as a deprecated alias (see `docs/DECISIONS.md` 2026-11-20 and `docs/API.md`). Routers in `routes/`, framework-agnostic logic in `services/`
- The API publishes its OpenAPI 3.1 document at `/api/v1/openapi.json` and a Swagger UI page at `/api/v1/docs`, its only HTML page
- Next.js has no route handlers; it only renders pages and calls this API
- Zod validation at every route boundary
- Auth: Supabase Auth login. The API verifies the Supabase JWT, it does not issue tokens. Admin TOTP 2FA via Supabase MFA
- Custom `requireRole()` middleware, scoped per Projekt and Wohnung
- Background jobs (BullMQ): nightly aggregation, monthly statement PDFs, email notifications
- Real-time (Socket.io): only if the dashboard needs live updates
- Hosting: Hetzner VPS with Docker Compose (api, web, Redis, worker) behind Nginx/Caddy + TLS. Invoice PDFs on a local Docker volume
- Performance target: 300 RPS on read-heavy dashboard endpoints at p95 below 200 ms with Redis caching, measured with k6 against a no-cache baseline
- Scaling plan (replicas, load balancing, rate limits, Redis as a future option with triggers): `docs/SCALING.md`. Order of the next backend steps: `docs/ROADMAP.md`

### Database
- Postgres hosted on Supabase, accessed with Drizzle ORM. Same Supabase project as Auth
- Domain model: Kunde, Projekt, Wohnung, Stromvertrag, plus `zaehler`, `preise`, `steuer`, `bemerkung`, users and metric time series
- Prototype data is seeded and synthetic only (GDPR). Metergrid ingestion is a documented adapter, not implemented
- Authorization enforced in app code, no RLS

## 3. Relationship to other D4D systems

| System | Relationship |
|---|---|
| `app.dachfuerdach.de` | Reference for structure, terminology, data concepts. TODO: define exactly what is reused and whether any data is synced |
| Tenant onboarding system (Supabase) | Fully separate. No shared DB, no shared auth |
| HubSpot | TODO: sync needed? |

## 4. Open decisions
- [ ] Google sign-in or email and password only (see DECISIONS 2026-11-09)
- [ ] Where the role lives: JWT claim or a `profile` table
- [ ] Portal domain (e.g. `portal.dachfuerdach.de`?)
- [ ] How landlord accounts are created (invite by `admin`? self-signup?)
- [ ] Data source for `/meine-daten`: manual entry, import, or sync from `app.dachfuerdach.de`
- [ ] Backup and restore strategy for the Supabase Postgres (plan, point-in-time recovery)
- [ ] Monorepo layout (single repo with `apps/web` + `apps/api`?)
