# D4D Portal: Threat Model

STRIDE per component and the OWASP API Security Top 10 (2023) mapped to the controls in this repository. Written 2026-11-20 against `dev` at `b2734bc` (issue #9). Every control names the file or test that implements it. Anything without one is listed as an open item.

Update this file in the same change that adds a component, a route group or a control, or closes an open item.

## 1. Scope and assets

**Assets, most sensitive first**

1. Real landlord and tenant data in Supabase Postgres (names, emails, addresses, contracts, prices), imported 2026-11-18 (`docs/DECISIONS.md`).
2. Admin accounts: an admin reads and changes every Kunde (`apps/api/src/routes/admin.ts`).
3. Secrets: `DATABASE_URL`, Supabase signing keys, Supabase secret and `service_role` keys, `SUPABASE_JWT_SECRET` (local and legacy only).
4. Integrity of contract data (Vertragsstatus, prices, Abschlag) and of the audit log.

**Actors:** anonymous internet user, signed-in Supabase user without a profile, `kunde`, `admin`, a person with repository or hosting console access, a compromised dependency.

**Deployments**

| Where | Status | Pieces |
|---|---|---|
| Dev: Render (API) and Vercel (web), from `dev` | Live, real data (`docs/DECISIONS.md` 2026-11-18) | web, API, Supabase Auth, Postgres |
| Production: Hetzner VPS, Docker Compose, Caddy | Planned (#5, #8) | web, API, Redis, worker, Caddy, plus Supabase |

## 2. Trust boundaries and data flow

```
Browser (web app, Supabase session)
   │ 1. password + TOTP            ┌──────────────────────┐
   ├──────────────────────────────▶│ Supabase Auth        │
   │ 2. access token (JWT, aal)    └──────────┬───────────┘
   │                                          │ JWKS (public keys)
   │ 3. HTTPS, Authorization: Bearer          ▼
   ├──────────────────────────────▶ [Caddy, planned] ─▶ Express API ── SQL (DATABASE_URL) ─▶ Postgres (Supabase)
   │                                                        │
   │                                                        └─ Redis ◀─ BullMQ worker   (planned)
```

Boundaries: browser to API (untrusted input), API to Postgres (privileged credential), browser to Supabase Auth (third party), Supabase's public Data API to Postgres (closed by revokes and RLS), hosting consoles to secrets.

The request pipeline is fixed in `apps/api/src/app.ts`: CORS, security headers, request log, JSON body (100 kB), then per route authentication, role, Projekt ownership, Zod validation, handler.

## 3. STRIDE per component

Columns: threat, current control (file or test), open item. Test names refer to `apps/api/test/api.test.ts` unless another file is named. SQL tests are in `apps/api/db/tests/`.

### 3.1 Web (Next.js, `apps/web`)

| STRIDE | Threat | Control | Open |
|---|---|---|---|
| Spoofing | A forged cookie makes the web app show admin pages | The routing cookie `d4d_mock_session` (`apps/web/src/lib/session.ts`) is a routing hint for `apps/web/src/middleware.ts` and the server layouts, `SameSite=Lax` and `Secure` on HTTPS (`cookieAttributes`). Every data call needs a valid token checked by the API (`apps/api/src/http/guards.ts`) | The cookie is written by client code, so it is readable and unsigned. A forged value shows admin page shells without data. Replacing it needs the Supabase session in an HttpOnly cookie that middleware can verify (O3) |
| Tampering | XSS changes or sends requests as the user | React escapes output; no `dangerouslySetInnerHTML` in `apps/web/src` (checked 2026-11-20). `apps/web/next.config.ts` sends a CSP (`connect-src` limited to the API and Supabase, `object-src 'none'`, `frame-ancestors 'none'`), `X-Frame-Options: DENY`, `nosniff`, a referrer policy, a permissions policy and HSTS | `script-src` keeps `'unsafe-inline'` for the App Router bootstrap scripts; nonces would make every page dynamic (O8) |
| Repudiation | n/a in the browser | Changes are audited by the API (3.2) | None |
| Information disclosure | Token theft through XSS | Short-lived Supabase access tokens | `@supabase/supabase-js` keeps the session in `localStorage` by default (`apps/web/src/lib/api/supabase-auth.ts`); demo mode keeps the token in the readable cookie `d4d_access_token` (`apps/web/src/lib/api/http.ts`). Both are readable by injected script (O8) |
| Information disclosure | Open redirect after login | The `next` parameter is resolved with the URL parser against the current origin and used only when it stays there (`sameSitePath` in `apps/web/src/app/login/login-view.tsx`), and refused when the resolved path still starts with `//`. This covers `/<tab>/host`, `/\host` and `/.//host` | None |
| Denial of service | Vercel limits | Hosting provider | None in code |
| Elevation of privilege | A kunde opens `/admin/*` | Middleware redirects (`apps/web/src/middleware.ts`); the API refuses anyway (`a kunde cannot reach admin routes`) | None |

### 3.2 API (Express, `apps/api`)

| STRIDE | Threat | Control | Open |
|---|---|---|---|
| Spoofing | Forged or expired token | `createTokenVerifier` (`apps/api/src/auth/token.ts`): algorithm allowlist (ES256/RS256 with JWKS, HS256 with a secret), audience `authenticated`, issuer, `exp` and `sub` required. Tests: `no token is 401`, `a token signed with another secret is 401`, `a token without exp is 401` | None |
| Spoofing | Role taken from the token | Role is read from `profile`, never from the JWT (`apps/api/src/auth/principal.ts`). Test: `a valid login without a profile is 403` | None |
| Spoofing | Admin without second factor | `requireRole()` demands `aal2` for admins (`apps/api/src/http/guards.ts`). Test: `an admin without MFA is refused` | Admins without TOTP can still enroll a factor with only their password (O1) |
| Spoofing | Demo logins in production | `apps/api/src/config.ts` refuses `DEMO_LOGINS=true` with `NODE_ENV=production` and an unset `NODE_ENV`; demo routes are only mounted when enabled (`apps/api/src/app.ts`). Test: `the config refuses demo logins in production and an unset NODE_ENV` | None |
| Tampering | Mass assignment, unknown or admin-only fields | Zod `.strict()` schemas, separate kunde and admin shapes (`apps/api/src/validation/inputs.ts`, `nonEmpty` in `apps/api/src/validation/fields.ts`). Tests: `a landlord cannot set admin-only fields`, `an empty PATCH is rejected` | None |
| Tampering | SQL injection | Drizzle parameterised queries (`apps/api/src/services/*.ts`); raw `sql` templates bind values | None |
| Tampering | Cross-Projekt writes through a child id | Child queries filter by `projektId` (for example `inProjekt` in `apps/api/src/services/zaehler.ts`); composite foreign key for Zähler to Wohnung. Tests: `a child id from another Projekt is 404`, `a Zähler cannot point at a Wohnung of another Projekt` | None |
| Repudiation | A change cannot be traced to a person | `writeAudit` in the same transaction as each change, field names only (`apps/api/src/services/audit.ts`). Test: `a change is written to the audit log with field names only` | Reads are not audited. Logs live only in the Render console (O10) |
| Information disclosure | Another landlord's data | `projektAccess` scopes by `kundeId` and answers 404 (`apps/api/src/http/guards.ts`); kunde routes use the session `kundeId` (`apps/api/src/routes/kunde.ts`). Tests: `a landlord lists only their own buildings`, `another landlord's Projekt is 404, not 403` | None |
| Information disclosure | Fields meant for staff only reach a kunde | Kunden get an allowlisted kunde view of the Projekt with a journey step and `portalFreigeschaltet` instead of `vertragsstatus`, gateway and contract fields (`toKundeProjekt`, `listProjekteOfKunde` in `apps/api/src/services/projekt.ts`). Tests: `the Projekt list carries the journey step and the unlock flag, not the Vertragsstatus`, `GET and PATCH of one Projekt return the kunde view to a kunde`. Admin overview omits login ids (test: `the overview bundle holds every Projekt with its rows and no login ids`) | None |
| Information disclosure | Errors and logs leak data | `errorHandler` returns codes only, no stack, no details on unique violations (`apps/api/src/http/errors.ts`); `requestLog` logs the route pattern, not the path (`apps/api/src/http/middleware.ts`) | None |
| Information disclosure | Email and meter number probing | Kunde cannot change their email (test: `a landlord cannot change their email, which would probe other landlords`); account linking answers the same 404 for unknown and taken emails (`linkKundeByEmail` in `apps/api/src/services/kunde.ts`); kunden cannot set the globally unique `zaehlernummerD4d` and `melo` (`zaehlerKundeCreateInput`, `zaehlerKundeUpdateInput` in `apps/api/src/validation/inputs.ts`, bug #15). Tests: `a landlord cannot set the D4D Zählernummer or the MeLo`, `kunde B gets the same answer for kunde A's D4D Zählernummer as for an unused one` (`authz-matrix.test.ts`) | None |
| Denial of service | Large bodies, request floods | `express.json({ limit: "100kb" })` (`apps/api/src/app.ts`); `rateLimits()` on every API route, strict on `POST /api/konto/verknuepfen` and `POST /api/demo/login` (`apps/api/src/http/rate-limit.ts`, test `test/rate-limit.test.ts`); pool of 10 connections (`apps/api/src/db/client.ts`); cursor pagination on the admin Projekt list and the audit log, `limit` at most 200 (`apps/api/src/validation/pagination.ts`). Test: `admin Projekt pages return every Projekt exactly once` | Rate limit is in memory and per process; the other list routes and `/admin/uebersicht` are unpaginated (O5) |
| Information disclosure | Public route inventory | `GET /api/openapi.json` and `/api/docs` are public on purpose (`apps/api/src/routes/docs.ts`): route paths, request schemas and field names, no data and no server URL. Demo routes are listed only when mounted (`apps/api/src/openapi/document.ts`) | None: kept public on purpose, see O11 |
| Tampering | Script injection on the docs page | Static page, Swagger UI pinned with subresource integrity, CSP on that route only: `default-src 'none'`, scripts from the pinned Swagger UI folder plus the hash of the one inline script (`apps/api/src/openapi/docs-page.ts`). Test: `/api/docs serves the Swagger UI page with a scoped CSP` | `style-src 'unsafe-inline'`, which Swagger UI needs |
| Elevation of privilege | A route without a guard | `scripts/check-routes.sh` in CI (`.github/workflows/process.yml`) fails a route without `requireRole()`, `requireSignedIn()` or `allowPublic`; the authz matrix (`apps/api/test/authz-matrix.test.ts`) calls every route under both `/api` and `/api/v1` | The check reads the 3 lines after the route call; a guard in a later line or a router-level guard would not be seen |
| Elevation of privilege | Kunde reaches admin functions | `requireRole("admin")` on every admin route (`apps/api/src/routes/admin.ts`) and on `anonymisieren` (`apps/api/src/routes/projekt.ts`). Tests: `a kunde cannot reach admin routes`, `only ended contracts can be anonymised, and only by an admin` | None |

### 3.3 Supabase Auth

| STRIDE | Threat | Control | Open |
|---|---|---|---|
| Spoofing | Credential stuffing, password guessing | Supabase Auth rate limits (dashboard setting, not in the repo); admins need TOTP for API access (`apps/api/src/http/guards.ts`) | TOTP not yet enrolled for every admin (O1) |
| Spoofing | Anyone signs up and claims a Kunde | Linking needs a confirmed email read from `auth.users`, not from the token, and works once (`apps/api/src/services/kunde.ts`). Tests: `a sign-up with another email is not linked`, `a second login with the same email cannot take over the Kunde`, `an unconfirmed email cannot claim a Kunde, even with email_verified set in its token` | Public sign-ups are still on; "Confirm email" must stay on (O2) |
| Tampering | User edits `user_metadata` to gain a role | Role and email confirmation are never read from metadata (`apps/api/src/auth/principal.ts`, `apps/api/src/services/kunde.ts`) | None |
| Repudiation | Who signed in when | Supabase Auth logs (console) | Retention depends on the Supabase plan (O10) |
| Information disclosure | Signing key or `service_role` key leak | API holds only the public JWKS URL in production (`apps/api/src/config.ts`, `docs/DECISIONS.md` 2026-11-18); the web holds only the publishable key | Rotation steps in `docs/RUNBOOK.md` Section 4 |
| Denial of service | Supabase outage | None (third party) | None |
| Elevation of privilege | A kunde profile switched to admin | Database triggers `profile_role_locked_while_kunde` and `kunde_user_must_have_kunde_role` (`apps/api/drizzle/0001_hardening.sql`). Tests: `kunde: cannot link an admin login`, `profile: that admin login still cannot be linked to a kunde` (`apps/api/db/tests/01_constraints.sql`) | None |

### 3.4 Postgres (Supabase)

| STRIDE | Threat | Control | Open |
|---|---|---|---|
| Spoofing | Supabase's public Data API used with the anon or a user key | Privileges revoked from `anon` and `authenticated`, RLS on with no policies (`apps/api/drizzle/0001_hardening.sql`). Tests: `apps/api/db/tests/02_security.sql` (RLS on all 8 tables, no policies, SELECT and DELETE denied, future tables and functions not granted) | None |
| Tampering | Invalid or inconsistent data | Check constraints, enums, composite foreign keys (`apps/api/src/db/schema/*.ts`, `apps/api/drizzle/`). Tests: `apps/api/db/tests/01_constraints.sql` | Some columns relaxed to NULL for the import (`0002_relax_for_import.sql`) |
| Repudiation | Direct SQL changes bypass the audit log | Audit rows are written by the API only | Changes made in the Supabase SQL Editor are not audited (O10) |
| Information disclosure | Over-privileged API credential | `.env.example` asks for a dedicated non-owner role | Which role the Render `DATABASE_URL` uses is not recorded; `service_role` bypasses RLS (`02_security.sql`: `service_role bypasses RLS (server only)`) (O6) |
| Information disclosure | Data loss or bad migration | Migrations are forward-only and reviewed (`docs/DATABASE.md`) | Backup and point-in-time recovery not set up or tested (O7, `docs/RUNBOOK.md` Section 5) |
| Denial of service | Connection exhaustion | Pool `max: 10` per API process (`apps/api/src/db/client.ts`) | None |
| Elevation of privilege | Function execution by API roles | `ALTER DEFAULT PRIVILEGES ... REVOKE EXECUTE` (`0001_hardening.sql`). Test: `privileges: new functions are not executable by anon or authenticated` | None |

### 3.5 Redis (planned, not built)

| STRIDE | Threat | Control | Open |
|---|---|---|---|
| Spoofing | Unauthenticated Redis reachable from outside | None yet | Bind to the Compose network only, no published port, password set (#8) |
| Tampering | Cache poisoning | None yet | Cache keys must include `kundeId` or `projektId`; cached values must never cross a scope |
| Information disclosure | One landlord served another's cached response | None yet | Cache only after `requireRole()` and `projektAccess`; key on the scope, never on the URL alone |
| Denial of service | Memory exhaustion | None yet | `maxmemory` with an eviction policy |
| Repudiation, Elevation of privilege | n/a | | |

### 3.6 BullMQ worker (planned, not built)

| STRIDE | Threat | Control | Open |
|---|---|---|---|
| Spoofing | Forged jobs pushed into Redis | None yet | Only the API and worker can reach Redis (3.5) |
| Tampering | Job payload names another Kunde's Projekt | None yet | Job handlers re-read data by id and must not trust payload fields beyond ids |
| Repudiation | Who triggered a PDF or mail | None yet | Write audit rows for job-triggered changes |
| Information disclosure | Statement PDFs on a shared volume; mail sent to the wrong address | None yet | Volume readable by the worker and API only; recipient taken from the database, never from the payload |
| Denial of service | Job floods | None yet | Concurrency and retry limits |
| Elevation of privilege | Worker uses an owner database role | None yet | Same dedicated role as the API (O6) |

### 3.7 Caddy reverse proxy (planned, not built)

| STRIDE | Threat | Control | Open |
|---|---|---|---|
| Spoofing | Client sets `X-Forwarded-For` to dodge the rate limit | `TRUST_PROXY` hop count (`apps/api/src/config.ts`, `app.set("trust proxy", ...)` in `apps/api/src/app.ts`); dev uses `TRUST_PROXY=1` on Render, confirmed by P1a6 on 2026-11-26 | Verify again behind Caddy that `req.ip` is the client address |
| Tampering | Traffic in clear text | None yet in the repo (Render and Vercel terminate TLS today) | Caddy with automatic TLS and HSTS (#8) |
| Information disclosure | Access logs with tokens or full paths | API logs route patterns only (`requestLog`) | Caddy access log must not log the `Authorization` header |
| Denial of service | Slowloris, big uploads | `express.json` limit (`apps/api/src/app.ts`) | Caddy timeouts and request body limit |
| Repudiation, Elevation of privilege | n/a | | |

## 4. OWASP API Security Top 10 (2023)

| Risk | Current control (file or test) | Open item |
|---|---|---|
| API1 Broken Object Level Authorization | `projektAccess` (`apps/api/src/http/guards.ts`) scopes every `/projekte/:projektId` route by the session `kundeId` and answers 404; child rows filter by `projektId` (`apps/api/src/services/zaehler.ts`, `wohnung.ts`, `stromvertrag.ts`). Tests: `ownership` group in `apps/api/test/api.test.ts` | Full role by route matrix test (#10) |
| API2 Broken Authentication | `apps/api/src/auth/token.ts` (algorithms, audience, issuer, `exp`), `apps/api/src/config.ts` (exactly one key source, issuer required in production, no demo logins in production), aal2 for admins in `guards.ts`. Tests: `authentication` group | O1 TOTP for all admins, O2 public sign-ups off, O8 tokens readable by script in the browser |
| API3 Broken Object Property Level Authorization | Writes: `.strict()` kunde and admin shapes (`apps/api/src/validation/inputs.ts`), kunde Zähler shapes without the globally unique numbers. Tests: `a landlord cannot set admin-only fields`, `a landlord cannot change their email, which would probe other landlords`, `a landlord cannot set the D4D Zählernummer or the MeLo`. Reads: kunde view of the Projekt by allowlist (`toKundeProjekt`); the overview hides login ids (test: `the overview bundle holds every Projekt with its rows and no login ids`) | Child rows (`wohnung`, `zaehler`, `stromvertrag`) are still returned whole; none of their columns is staff-only today |
| API4 Unrestricted Resource Consumption | 100 kB JSON limit (`apps/api/src/app.ts`), `rateLimits()` on every API route, strict on account linking and demo login (`apps/api/src/http/rate-limit.ts`), audit list capped at 200 rows unpaginated, cursor pagination with `limit` at most 200 on the admin Projekt list and the audit log (`services/page.ts`), pool max 10 (`db/client.ts`) | O5 in-memory rate limit, per process; other lists unpaginated |
| API5 Broken Function Level Authorization | `requireRole("admin")` on all admin routes (`apps/api/src/routes/admin.ts`) and on `anonymisieren` (`routes/projekt.ts`); CI check `scripts/check-routes.sh`. Tests: `a kunde cannot reach admin routes`, `the overview bundle is admin only`, `only ended contracts can be anonymised, and only by an admin` | `check-routes.sh` only looks 3 lines ahead (3.2) |
| API6 Unrestricted Access to Sensitive Business Flows | Account linking: confirmed email from `auth.users`, once per Kunde, rate limited, same answer for unknown and taken emails (`apps/api/src/services/kunde.ts`, `routes/kunde.ts`). Tests: `account linking` group | O2 public sign-ups on; imported real emails should be checked before sign-up is opened (sheet import log) |
| API7 Server Side Request Forgery | No route fetches a URL from user input. The only outbound call is the JWKS fetch to the URL from config (`apps/api/src/auth/token.ts`) | Re-check when mail, PDF or Metergrid adapters are added |
| API8 Security Misconfiguration | Fail-closed config (`apps/api/src/config.ts`), `x-powered-by` off and one CORS origin without credentials (`apps/api/src/app.ts`, `cors()` in `http/middleware.ts`), `securityHeaders` (`nosniff`, `no-store`, `no-referrer`), no stack traces (`http/errors.ts`), database lockdown (`drizzle/0001_hardening.sql`, test `db/tests/02_security.sql`) | O3 readable routing cookie, O8 tokens readable by script, Supabase dashboard settings are not in code (O2, checklist in `docs/RUNBOOK.md` Section 6) |
| API9 Improper Inventory Management | Route list in `docs/API.md` and the generated OpenAPI document (`apps/api/src/openapi/`, a test fails when a registered route is missing from it); one router behind `/api/v1` and its deprecated alias `/api` (`apps/api/src/app.ts`); demo routes mounted only with `DEMO_LOGINS` (`apps/api/src/app.ts`); dependencies in `docs/DEPENDENCIES.md`; every route checked by `scripts/check-routes.sh` | Old Render and Vercel deployments and demo profiles in Supabase (sheet import log: 4 kept profiles) need a review (O9) |
| API10 Unsafe Consumption of APIs | Supabase token claims parsed with Zod (`claimsSchema` in `apps/api/src/auth/token.ts`); email confirmation read from `auth.users`, not from user-writable metadata (`services/kunde.ts`). Test: `an unconfirmed email cannot claim a Kunde, even with email_verified set in its token`. The sheet import validates every cell (`apps/api/src/db/import/validate.ts`) | None |

## 5. Open security items

Ordered by risk to the live dev deployment, which holds real data.

| # | Item | Where | Severity | Next step |
|---|---|---|---|---|
| O1 | TOTP for all admins. Until an admin enrolls a factor, anyone with that admin's password can enroll one and pass aal2 | Supabase console; `guards.ts` enforces aal2 only once enrolled | High | Done: confirmed by P1a6 on 2026-11-26 (`docs/RUNBOOK.md` Section 6.1) |
| O2 | Public sign-ups are on. "Confirm email" must stay on | Supabase console (Authentication settings) | High | Done: sign-ups off, confirmed by P1a6 on 2026-11-26 (`docs/RUNBOOK.md` Section 6.2) |
| O3 | The routing cookie `d4d_mock_session` is readable and unsigned. Since #36 it is `Secure` on HTTPS and documented as a hint only | `apps/web/src/lib/session.ts`, `apps/web/src/middleware.ts` | Low (no data access, shows admin page shells) | Move the Supabase session into an HttpOnly cookie (`@supabase/ssr`, a new dependency) and verify it in middleware before production |
| O4 | `vertragsstatus` (and gateway fields) visible to kunden | `apps/api/src/services/projekt.ts` | Medium | Closed 2026-11-20 (#36): kunden get `toKundeProjekt` with the journey step and `portalFreigeschaltet`. The step is shown on purpose, the Dashboard stepper needs it; mapping in `docs/DECISIONS.md` 2026-11-20 |
| O5 | In-memory rate limit, per process (a general limit on every API route exists since #35) | `rateLimits()` in `apps/api/src/http/rate-limit.ts` | Medium | A global limit at the edge or in a shared store once more than one API process runs |
| O6 | Database role of the deployed `DATABASE_URL` not recorded | Render env | Medium | Confirm it is a dedicated non-owner role, not `postgres` or `service_role` |
| O7 | No tested backup and restore | Supabase plan | Medium | Enable PITR or at least daily backups and run the restore drill in `docs/RUNBOOK.md` Section 5 |
| O8 | Browser: tokens readable by script (`localStorage`, `d4d_access_token` cookie in demo mode). CSP and security headers added in #36, but `script-src 'unsafe-inline'` does not stop injected inline script, and CSP does not restrict navigation, so an injected script could still read and send a token | `apps/web/src/lib/api/supabase-auth.ts`, `apps/web/src/lib/api/http.ts`, `apps/web/next.config.ts` | Medium | Keep third-party scripts out; nonce-based CSP and HttpOnly session together with O3 |
| O9 | Inventory: demo profiles in Supabase, stale deployments | Supabase, Render, Vercel | Low | Checklist: `docs/RUNBOOK.md` Section 6.3; stale Render and Vercel deployments still to review |
| O10 | Logs and audit: only API writes are audited; SQL Editor changes are not; log retention depends on plans | Render, Supabase | Low | Decide log retention; use the SQL Editor for reads only |
| O11 | `/api/openapi.json` and `/api/docs` are public on every deployment and list all admin routes and audit field names | `apps/api/src/routes/docs.ts` | Low | Closed 2026-11-20: kept public. The web bundle already ships every route path, and access rests on the guards, not on hidden paths. Revisit if the document ever carries example values from real rows or routes the web app does not call |
| O12 | Claude connection (MCP): a model steered by text a landlord typed (`kundeNotiz`, `bemerkung`, names) could call admin write tools, including email changes, deletes, anonymisation, invoices and invitations. The preview then confirm token is returned to the model, so it stops accidents, not a steered model. A plain web admin token also works on `/mcp` until OAuth tokens get their own audience | `apps/api/src/mcp/server.ts`, `apps/api/src/mcp/confirm.ts` | Medium | Off unless `MCP_ENABLED=true`. Admins never choose "always allow" for write tools, so Claude asks before each one. Decide whether the irreversible and account-linking tools need an approval the model cannot produce (for example a confirm link in the admin web). Audience separation with the OAuth step (phase B/C) |
