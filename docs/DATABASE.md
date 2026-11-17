# D4D Portal: Database schema

> Source of truth: `apps/api/src/db/schema/*.ts` (Drizzle). SQL lives in `apps/api/drizzle/`. This file explains the intent. Decided with the human on 2026-11-10 and revised on 2026-11-16, see `docs/DECISIONS.md`.

Postgres on Supabase (Frankfurt, eu-central-1), accessed only by the Express API. 11 tables. Based on the V2 schema document (tenant onboarding, never implemented) and the schema handover of 2026-11-16, reduced to what the landlord portal uses.

## 1. Model

```
auth.users (Supabase) 1──1 profile (role)
auth.users            1──0..1 kunde ──< projekt ──< wohnung ──< stromvertrag ──< abrechnung
                                  │        │  └──< zaehler (wohnung_id null for building meters)
                                  │        ├──1 projekt_intern   (admin only)
                                  │        └──< projekt_dokument (Reststromtarif metadata)
                                  └──< einladung
audit_log (no foreign keys, append-only)
```

| Table | One row per | Notes |
|---|---|---|
| `profile` | login | Holds the role (`kunde` or `admin`). Never read the role from Supabase user metadata. |
| `kunde` | landlord | Exists before the login. Holds tax status, contact person, billing address once. |
| `projekt` | building | Prices are defaults, copied to contracts by the API. Everything a kunde may see. |
| `projekt_intern` | building | `interne_notiz`, D4D fees. Split off so `SELECT *` on `projekt` cannot leak them. |
| `projekt_dokument` | uploaded file | Metadata only. Uploads come in a later iteration; no route writes this table yet. |
| `wohnung` | apartment | Stable. Label unique per Projekt. |
| `zaehler` | meter | Unterzähler belong to a Wohnung, other arts to the building. |
| `stromvertrag` | tenant contract | V2 name (was Mietverhältnis). History per Wohnung. |
| `abrechnung` | annual invoice per contract and period | Results only. A correction is a new row with the next sequence number. |
| `einladung` | invitation | Per Kunde, token stored as SHA-256 hash. |
| `audit_log` | admin or kunde change | Append-only. Column names only, never values. |

Removed on 2026-11-16: `termin` and `team_mitglied` (bookings go through Calendly) and `chat_nachricht` (chat assistant dropped).

## 2. Rules the database enforces

- **Ownership shape:** `kunde` > `projekt` > `wohnung` > `stromvertrag` > `abrechnung`. A `zaehler` must sit in the same Projekt as its Wohnung (composite key). An `einladung` that names a Projekt must belong to the same Kunde.
- **Login link:** `kunde.user_id` may only point at a login whose profile role is `kunde`, and that role is locked while linked. One login owns at most one Kunde.
- **Prices:** euro per kWh, `numeric`, never float. The check rejects values of 2 or more, so a ct/kWh value (27) is refused instead of stored. Money amounts are non-negative.
- **Tenants:** at most one open-ended contract per Wohnung, dated contracts cannot overlap (`startdatum` and `enddatum` are inclusive), end date needs a start date. Contracts without a start date are unfinished data.
- **Meters:** one Unterzähler per Wohnung. `art = unterzaehler` requires a Wohnung, every other art forbids one. D4D meter number and MeLo are globally unique. MeLo is 33 characters (DE plus 31), MaLo is 11 digits.
- **Invoices:** number format `AR-YYYY-XXX-ZZZZ-NNN`, unique. Period end after start, end reading not below start reading, `verbrauch_gesamt_kwh` equals end minus start, PV share plus grid share equals the total, `autarkie_quote` between 0 and 100. A contract with invoices cannot be deleted.
- **Invitations:** hash only (64 hex characters), lowercase email, one open invitation per Kunde, none for a Kunde who already has a login.
- **Audit log:** UPDATE, DELETE and TRUNCATE are blocked. No foreign keys, so entries outlive the rows they describe. `entitaet` covers kunde, projekt, projekt_intern, wohnung, zaehler, stromvertrag and einladung.
- **Text limits:** `kunde_notiz` 2000, `interne_notiz` 4000.
- **No bank data:** no IBAN or account column exists anywhere (tested). SEPA stays with Qonto when it is built.

## 3. Access control

Authorization stays in the API (`requireRole()`, scoped by session user). The database adds a deny-all net because Supabase exposes `public` tables to the anon key by default:

1. RLS is enabled on all 11 tables with no policies.
2. Privileges on tables, sequences and functions are revoked from `anon` and `authenticated`, plus `USAGE` on schema `public`. Default privileges are revoked so future tables start closed.
3. `btree_gist` lives in the `extensions` schema, not `public`.

The API connects with a server-side database role (direct or pooler connection string). **The `service_role` key bypasses RLS and must never reach the browser.**

How the API scopes queries: `requireRole()` loads the role from `profile` and, for a kunde, the own `kunde.id`. Every route under `/api/projekte/:projektId` runs `projektAccess`, which answers 404 unless the Projekt belongs to that Kunde (admins pass). Services then filter every child row by that Projekt id. `projekt_intern` is only read on `/api/admin/*` routes.

## 4. Differences from V2 (and why)

| V2 | Here | Reason |
|---|---|---|
| `wohnung` carries meter fields, `typ` | separate `zaehler` table, `wohnung` only has a label | The UI has building meters (Allgemeinstrom, PV, Summenzähler) without a Wohnung. `ARCHITECTURE.md` already lists `zaehler`. |
| `zaehlertyp` = eHZ or 3-Punkt | `zaehler.art` (role) and `zaehler.bauart` (hardware) | The UI's "Zählertyp" means "Unterzähler", V2's means hardware. Both kept. |
| `we_nummer` removed | not present | As V2. |
| `kunde.kleinunternehmer` | `kunde.umsatzsteuerpflichtig` plus `ust_id` | The UI asks "umsatzsteuerpflichtig". Kleinunternehmer is the inverse. |
| `kunde.name` | `vorname`, `nachname`, optional `firma` | The UI contact form has both names. |
| no Abschlag on `projekt` | `projekt.abschlag_default` | The UI has one Abschlag per building and requires it. |
| `anschrift` single text | structured address columns | The UI validates street, number, 5 digit PLZ, city. |
| `abrechnung` with line items | `abrechnung` with results only | Decided 2026-11-16. Line items and a net/gross split come with the billing run. |
| `mandat`, `zahlung`, Premium fields | not built | Out of scope. Tenant onboarding fields (`anrede`, `abschlag_start_monat`, `kontoinhaber`, `gdpr_consent_at`, `mieterstrom_teilnahme`) are also left out. |
| `reststromvertrag` single text | `reststrom_anbieter`, `reststrom_tarif` | As V1. |

## 5. What the UI and shared package must change

The web app still runs on its mock API and the old `packages/shared` types. Before it is wired to the API (`docs/API.md`):

- Tax status, contact person and billing address move from the Projekt sections to the Kunde (`GET/PATCH /api/kunde`).
- Prices: the UI shows ct/kWh, the API takes and returns EUR/kWh.
- Building meters have one number in the UI (`nummer`). The database has `zaehlernummer_alt` and `zaehlernummer_d4d`.
- Termine, chat and the mock outbox have no backend. Termine link to Calendly instead.
- Invitations are per Kunde. The API returns the plain token once; there is no mail sending yet.

## 6. Applying and testing

```bash
npm run db:local -w @d4d/api      # local Postgres 17 in Docker on port 54329: stand-ins, migrations, demo seed
npm run db:generate -w @d4d/api   # after editing src/db/schema, creates a new migration
npm run db:test -w @d4d/api       # throwaway Postgres 17: migrations, 169 assertions, drift check
DATABASE_URL=... npm run db:migrate -w @d4d/api   # apply to Supabase
```

`db:test` and `db:local` recreate `anon`, `authenticated`, `service_role` and `auth.users` with Supabase's permissive default grants, so the deny-all hardening is tested from the real starting point. Not covered: a real Supabase project (see open items).

Never edit an applied migration. Add a new one. `0001_hardening.sql` is hand-written and is not tracked by the Drizzle snapshot, so changes to triggers or exclusion constraints go in a new custom migration (`drizzle-kit generate --custom`). The 2026-11-16 revision regenerated `0000` because v1 had never been applied anywhere.

## 7. Retention and erasure

- Tenants: erasure means anonymising `stromvertrag` names and address and setting `anonymisiert_at`, not deleting rows (`POST /api/projekte/:id/stromvertraege/:id/anonymisieren`, admin, ended contracts only). Deleting a Kunde, Projekt, Wohnung or Stromvertrag that still has history is blocked on purpose.
- `abrechnung` rows keep no tenant name of their own: they show the (possibly anonymised) name of their contract.
- `audit_log` stores the actor's email as text. Decide a retention period before real data exists.

## 8. Open items

- Run the migrations on a real Supabase project (roles, `extensions` schema, default privileges for `supabase_admin`) and re-check with the Supabase security advisor.
- Create a dedicated database role for the API instead of using `postgres`.
- Abrechnung: how part-months are counted for `verbrauch_hochgerechnet_kwh`, line items, net/gross VAT split, and whether `abrechnung` joins the audit enum.
- Backup and point-in-time recovery plan (open in `ARCHITECTURE.md`).
- Missing in the data model on purpose: consumption time series, SEPA. Add as migrations when needed.
