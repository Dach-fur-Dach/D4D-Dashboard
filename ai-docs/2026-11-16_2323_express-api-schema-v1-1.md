# Express API and schema v1.1

- **Date / time:** 2026-11-16 23:23
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Sonnet 5.5 and Claude Opus 5.5 (model switched mid-session)
- **Task given:** Build a large chunk of the backend: Express migration, Drizzle schema per the schema handover doc, landlord and admin CRUD routes. Remove Termine (Calendly instead) and the chat/RAG system. Tenant data stays blank for now. Seeded sample data, three demo logins, Supabase login later. Only required dependencies, kept in a maintained list. Test against local Postgres; the human adds Supabase credentials for the final check.
- **Status:** Partially done
- **Issues opened:** None

## 1. Summary
Brought the uncommitted schema v1 from the main checkout into this worktree, removed `termin`, `team_mitglied` and `chat_nachricht`, added `abrechnung` as specified in the handover, and regenerated the core migration. Replaced the Hono skeleton with an Express API: Supabase JWT verification, role from `profile`, MFA for admins, per-Projekt ownership scoping, audit log writes, invitations, and 35 routes plus `/health`. Added a demo seed with three demo logins, local DB tooling, 29 API integration tests, and docs for the API and dependencies. Not run against a real Supabase project, and the web app is not wired to the API.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/src/db/schema/*.ts`, `drizzle.config.ts` | added (copied from main checkout), modified | Removed termin, team_mitglied, chat_nachricht and their enums. Added `abrechnung`. Audit enum extended. Numerics in number mode |
| `apps/api/drizzle/*` | added | `0000` regenerated (11 tables), `0001_hardening.sql` without the termin exclusion constraint |
| `apps/api/db/*` | added (copied), modified | Fixtures and tests without termin/chat, 10 new abrechnung assertions, `local.sh` for the dev DB |
| `apps/api/src/index.ts` | deleted | Hono skeleton |
| `apps/api/src/{app,server,config,deps}.ts` | added | Express app, startup, env validation |
| `apps/api/src/auth/*`, `src/http/*` | added | Token verify and sign, principal, guards, errors, CORS, headers, request log, rate limit |
| `apps/api/src/routes/*`, `src/services/*`, `src/validation/*` | added | Routes per resource, business logic, Zod inputs |
| `apps/api/src/db/{client,seed,demo-personas}.ts` | added | Pool and Drizzle, demo data |
| `apps/api/test/*` | added | `run.sh` and `api.test.ts` (26 tests) |
| `apps/api/.env.example` | added | |
| `apps/api/package.json`, `package-lock.json` | modified | +express, +jose, +@types/express, -hono, -@hono/node-server, new scripts. Lockfile started from the main checkout's (which already had the v1 drizzle deps) |
| `scripts/check-routes.sh` | modified | Checks `router.`/`app.` calls; accepts `allowPublic` and `requireSignedIn()` |
| `docs/API.md`, `docs/DEPENDENCIES.md` | added | |
| `docs/DATABASE.md`, `docs/DECISIONS.md`, `AI_LOGS.md`, `ai-docs/2026-11-10_*` | added or modified | Copied from the main checkout first, then updated. DECISIONS has a new top entry |
| `README.md`, `README.de.md` | modified | apps/api line |

## 3. How it was implemented
Request order: CORS (one origin, no credentials), security headers, request log, JSON body (100 kB), then per route `requireRole(...)`, `projektAccess`, Zod parse, service call. `requireRole` verifies the bearer token with `jose` (JWKS for new Supabase projects, HS256 for legacy and local), loads `profile.role` and the linked `kunde.id`, and refuses admins without `aal2`. `projektAccess` answers 404 unless the Projekt belongs to the session's Kunde; services filter every child row by that Projekt id, and the composite foreign keys catch cross-Projekt ids in bodies. Every write runs in a transaction with an `audit_log` row that lists field names only. Invitations: 32 random bytes, SHA-256 hash stored, 7 days, a new one revokes the open one, acceptance claims the row with an atomic UPDATE and requires the token email to equal the invited email. Errors map Zod to 400 `validation`, check violations to 400 `invalid`, unique violations to a detail-free 409.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Regenerate `0000` instead of a drop migration | 0002 that drops the tables | v1 was never applied anywhere; human said to remove them from v1 |
| `abrechnung` results only | Line items and VAT split now | Human's choice; open points in the handover doc |
| REST per resource on the new tables | Keep the old section-based contract of the web mock | The old shared types no longer match the schema (human said they are wrong) |
| Validation schemas in `apps/api/src/validation`, enum values from the Drizzle enums | Move them to `packages/shared` now | The web app does not use them yet; one source for enum values. Move when the web is wired |
| `jose` for JWT | `@supabase/supabase-js`, `jsonwebtoken` | Small, no deps, does JWKS and HS256 |
| Own CORS, headers, log, rate limit | `cors`, `helmet`, `pino`, `express-rate-limit` | Human asked for minimal dependencies; each is a few lines |
| Demo tokens signed locally with HS256 | Real Supabase demo users | No credentials yet; the same verification path as legacy Supabase |
| A kunde may edit prices and contracts of their building | Admin-only | The mock lets the landlord fill Preise and Mieter. Status, model and metering fields are admin-only |

## 5. Deviations from docs
`ARCHITECTURE.md` lists BullMQ jobs, Redis and Docker Compose: none are built yet. The web app still models Termine and chat; the backend no longer has them. The old Hono-era comment in `apps/web/src/lib/api/index.ts` was left (frontend lane).

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (public: `/health`, invitation preview, demo routes; `annehmen` uses `requireSignedIn()`. `check-routes.sh` passes)
- [x] `kunde` queries are scoped to the session user (kundeId from `profile`, `projektAccess`, tested)
- [x] Inputs validated with Zod (strict objects, unknown fields rejected)
- [x] No secrets or real customer data committed (synthetic `.test` data, `.env.example` only)
- [x] Schema change approved by the human on 2026-11-16 (question rounds)

## 7. How to test / verify
```bash
npm run db:test -w @d4d/api   # PASS: 169 assertions, no drift
npm test -w @d4d/api          # 29 tests pass
npm run typecheck             # all workspaces
npm run check:routes
```
Needs Docker. Manual: copy `.env.example` to `.env`, `npm run db:local -w @d4d/api`, `npm run dev:api`, then `POST /api/demo/login` with `{"persona":"mueller"}` and call `GET /api/projekte` with the token.

## 8. Open questions and TODOs
- Supabase: set `SUPABASE_JWKS_URL` and `SUPABASE_JWT_ISSUER`, run `db:migrate` against the project with a dedicated non-owner DB role, enable "Confirm email" so the email used for invitation matching is verified, run the security advisor.
- Tenant data and billing run (writes `abrechnung`), part-month rule, line items, VAT split.
- Frontend: `httpApi` replacing the mock, Kunde-level tax and contact, Calendly instead of Termine, remove chat. Leo and Jasper.
- Uploads (`projekt_dokument`), invitation mail, BullMQ, Redis, Docker Compose.
- The rate limiter is per process. Replace it with Redis before running more than one API process.
- On errors the request log shows the route without the `/api` prefix (Express resets `baseUrl`). Cosmetic.
- The main checkout still holds the same v1 files uncommitted. When this branch is merged, discard those copies there or they will conflict.
- No GitHub issues were opened for the above.

## 9. Review focus
1. `src/http/guards.ts` and `src/auth/*`: token verification, role load, MFA, ownership check.
2. `src/services/einladung.ts`: acceptance flow and email binding.
3. `validation/inputs.ts`: which Projekt fields a kunde may change.
4. `0000_core_schema.sql` was regenerated; `0001_hardening.sql` lost only the termin constraint.

## 10. Security review result
The `security-reviewer` found no high-severity issue: every route is guarded, a kunde cannot reach another Kunde's rows, and strict schemas block mass assignment. Fixed and tested in this session:
- M1: demo logins could run when `NODE_ENV` was unset. `NODE_ENV` is now required, demo logins are refused in production, the issuer is required in production, and demo login is rate limited.
- L2: tokens without `exp` were accepted. `exp` and `sub` are now required claims.
- L1 (part): the invitation accept limiter now runs before authentication.
- M4 (part): a kunde can no longer change the Kunde email, which was unique across landlords and so let a 409 confirm another landlord's address.

Open, needs a human decision:
- M3: the kunde sees every `projekt` column, including `vertragsstatus`, `strompreismodell` and gateway fields. The UI needs `vertragsstatus` to unlock sections and the 2026-11-10 review kept it on `projekt`, but `ARCHITECTURE.md` says customers do not see it. Decide, then add an explicit kunde column set.
- M2: invitation matching trusts the token's `email`. Supabase must have "Confirm email" on, or the API must check `email_confirmed_at` through the admin API.
- M4 (rest): `zaehlernummer_d4d` and `melo` are globally unique and kunde-editable, so a 409 confirms a number exists in another building. Make them admin-only or unique per Projekt.
- L1 (rest): set `TRUST_PROXY=1` behind Caddy, otherwise all clients share one rate-limit bucket. The in-memory limiter resets when it holds 10,000 IPs.
- L3: constraint names are returned on 400 `invalid`; useful for the UI, reveals schema names.
- L4: a kunde can change default prices and set `serviceModell` on a contract (admin-only on the Projekt). Product decision.
- L5: `check-routes.sh` accepts `allowPublic` and `requireSignedIn()` in any file and does not see `router.route()`.
