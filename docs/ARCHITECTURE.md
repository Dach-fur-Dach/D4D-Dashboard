# D4D Portal: Architecture

> Source: concept architecture diagram (`d4d_portal_architecture.png`). Self-hosted backend, Better Auth, single Postgres database.

## 1. Overview

```
Client Frontend (/meine-daten, /fragen-antworten, role: kunde)
        │  HTTPS / JSON, CORS: portal domain only
        ▼
Backend (Node + Hono, Better Auth, requireRole())  ── SQL ──▶  Postgres (Drizzle)
        ▲
        │  HTTPS / JSON, CORS: same origin
Admin Surface (/admin/*, role: admin, 2FA required)
```

Two roles, one app. Authorization is enforced by `requireRole()` middleware, not by a separate identity server and not by Postgres RLS.

## 2. Components

### Client Frontend
- Next.js App Router
- Routes: `/meine-daten`, `/fragen-antworten`
- Role: `kunde` (landlord)
- Auth: Better Auth session cookie

### Admin Surface
- Same Next.js app, routes under `/admin/*`, role-gated
- Role: `admin` (D4D staff)
- Auth: Better Auth session + 2FA required
- Can see fields hidden from customers: Vertragsstatus, Interne Notiz

### Backend (self-hosted)
- Node + Hono
- REST routes per resource
- Better Auth: sessions + TOTP 2FA
- Custom `requireRole()` middleware (`kunde` / `admin`)
- Hosting: own VPS behind Nginx/Caddy + TLS (candidate: existing Contabo box)

### Database
- Postgres, Drizzle ORM
- Tables: `projekt`, `mieter`, `zaehler`, `preise`, `steuer`, `bemerkung`, plus Better Auth tables (`users`, sessions, etc.)
- Authorization enforced in app code, no RLS

## 3. Relationship to other D4D systems

| System | Relationship |
|---|---|
| `app.dachfuerdach.de` | Reference for structure, terminology, data concepts. TODO: define exactly what is reused and whether any data is synced |
| Tenant onboarding system (Supabase) | Fully separate. No shared DB, no shared auth |
| HubSpot | TODO: sync needed? |

## 4. Open decisions
- [ ] Portal domain (e.g. `portal.dachfuerdach.de`?)
- [ ] How landlord accounts are created (invite by `admin`? self-signup?)
- [ ] Data source for `/meine-daten`: manual entry, import, or sync from `app.dachfuerdach.de`
- [ ] Backup and restore strategy for Postgres on the VPS
- [ ] Monorepo layout (single repo with `apps/web` + `apps/api`?)
