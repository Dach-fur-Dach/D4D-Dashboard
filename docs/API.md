# D4D Portal: API

> Express API in `apps/api`. Every route below `/api` except the marked public ones needs a Supabase access token (`Authorization: Bearer <jwt>`). The role comes from the `profile` table, never from the token. Admins additionally need an MFA session (`aal2`).

## 1. Running it locally

```bash
cp apps/api/.env.example apps/api/.env   # then set SUPABASE_JWT_SECRET to a random string
npm run db:local -w @d4d/api             # Postgres in Docker, migrations, demo seed
npm run dev:api                          # http://localhost:4000
npm test -w @d4d/api                     # integration tests on a separate throwaway database
```

Demo logins (only with `DEMO_LOGINS=true`, refused in production):

```bash
curl -s -X POST localhost:4000/api/demo/login -H 'content-type: application/json' -d '{"persona":"mueller"}'
```

Personas: `admin` (D4D Admin, MFA), `mueller` (Klaus Müller, one building, portal live, tenant change in WE 3), `berger` (Berger Hausverwaltung GmbH, VAT registered, two buildings, one GGV with Summenzähler). The seed also creates Jonas Schmidt, a new customer with an open invitation and no login; `db:local` prints the invitation token.

## 2. Routes

Bodies are JSON. Prices are EUR per kWh. Dates are `YYYY-MM-DD`. PATCH bodies take only the fields to change and reject unknown fields.

### Session and landlord (`kunde`)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/me` | kunde, admin | Role, MFA state, own Kunde record |
| GET | `/api/kunde` | kunde | Contact, billing address, tax status |
| PATCH | `/api/kunde` | kunde | Change them (not the email: admins change it) |
| GET | `/api/projekte` | kunde | Own buildings with Wohnung and Zähler counts |

### One building (kunde for their own, admin for any)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET | `/api/projekte/:projektId` | kunde, admin | Projekt (never internal data) |
| PATCH | `/api/projekte/:projektId` | kunde, admin | Kunde: address, prices, Reststrom, note. Admin: also status, model, metering |
| GET, POST | `/api/projekte/:projektId/wohnungen` | kunde, admin | List, add |
| PATCH, DELETE | `/api/projekte/:projektId/wohnungen/:wohnungId` | kunde, admin | Rename, delete (409 while contracts exist) |
| GET, POST | `/api/projekte/:projektId/zaehler` | kunde, admin | List, add |
| PATCH, DELETE | `/api/projekte/:projektId/zaehler/:zaehlerId` | kunde, admin | Change, delete |
| GET, POST | `/api/projekte/:projektId/stromvertraege` | kunde, admin | List, add (missing prices are copied from the Projekt) |
| PATCH | `/api/projekte/:projektId/stromvertraege/:vertragId` | kunde, admin | Change, end (`enddatum`) |
| POST | `/api/projekte/:projektId/stromvertraege/:vertragId/anonymisieren` | admin | Anonymise an ended contract |
| GET | `/api/projekte/:projektId/abrechnungen` | kunde, admin | Annual invoices (empty until the billing run exists) |

### Admin

| Method | Path | Purpose |
|---|---|---|
| GET, POST | `/api/admin/kunden` | List with account status, create |
| GET, PATCH | `/api/admin/kunden/:kundeId` | Read, change |
| POST | `/api/admin/kunden/:kundeId/projekte` | New building for a Kunde |
| POST | `/api/admin/kunden/:kundeId/einladungen` | New invitation, revokes the open one. Returns the token once |
| GET | `/api/admin/projekte` | All buildings with Kunde and account status |
| GET, PUT | `/api/admin/projekte/:projektId/intern` | Interne Notiz, D4D fees |
| GET | `/api/admin/projekte/:projektId/audit` | Last 200 changes |
| GET | `/api/admin/einladungen` | Last 200 invitations (never the token) |
| POST | `/api/admin/einladungen/:einladungId/widerrufen` | Revoke |

### Registration

| Method | Path | Access | Purpose |
|---|---|---|---|
| GET | `/api/einladungen/:token` | public, rate limited | Email, name, building for the sign-up page |
| POST | `/api/einladungen/:token/annehmen` | signed in, no role yet | Links the new Supabase user to the Kunde. Email must match the invitation |

The landlord first signs up with Supabase (password or Google) using the invited email, then calls `annehmen` with that session. Supabase must have "Confirm email" on: the API trusts the `email` claim of the token for the match.

## 3. Errors

| Status | `error` | Meaning |
|---|---|---|
| 400 | `validation` | Body failed Zod validation, `issues` lists path and German message |
| 400 | `invalid` | A database rule rejected the values, `constraint` names it |
| 401 | `unauthorized` | No token, or not a valid Supabase token |
| 403 | `forbidden` / `mfa_required` | Wrong role, or admin session without MFA |
| 404 | `not_found` | Missing, or belongs to someone else (indistinguishable on purpose) |
| 409 | `conflict` / `in_use` / named code | Duplicate, still referenced, or a state rule (`anonymisiert`, `vertrag_laeuft_noch`, `bereits_registriert`) |
| 429 | `too_many_requests` | Rate limit on the public invitation routes |

## 4. Not built yet

- Tenant data: consumption time series and the billing run that writes `abrechnung`.
- File uploads (`projekt_dokument`), mail sending for invitations, BullMQ, Redis.
- An `httpApi` in `apps/web` that replaces the mock.
