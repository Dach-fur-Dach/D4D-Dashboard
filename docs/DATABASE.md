# D4D Portal: Database schema

> Source of truth: `apps/api/src/db/schema/*.ts` (Drizzle). SQL lives in `apps/api/drizzle/`. This file explains the intent. Decided with the human on 2026-11-10 and revised on 2026-11-16, see `docs/DECISIONS.md`.

Postgres on Supabase (Frankfurt, eu-central-1), accessed only by the Express API. 8 tables, as in the final design doc "D4D Portal DB Schema: Context Handover" (2026-11-16). Based on the V2 schema document (tenant onboarding, never implemented), reduced to what the landlord portal uses.

## 1. Model

```
auth.users (Supabase) 1──1 profile (role)
auth.users            1──0..1 kunde ──< projekt ──< wohnung ──< stromvertrag ──< abrechnung
                                           └──< zaehler (wohnung_id null for building meters)
audit_log (no foreign keys, append-only)
```

| Table | One row per | Notes |
|---|---|---|
| `profile` | login | Holds the role (`kunde` or `admin`). Never read the role from Supabase user metadata. |
| `kunde` | landlord | Exists before the login. Holds tax status, contact person, billing address once. |
| `projekt` | building | Prices are defaults, copied to contracts by the API. Everything a kunde may see. |
| `wohnung` | apartment | Stable. Label unique per Projekt. |
| `zaehler` | meter | Unterzähler belong to a Wohnung, other arts to the building. |
| `stromvertrag` | tenant contract | V2 name (was Mietverhältnis). History per Wohnung. |
| `abrechnung` | annual invoice per contract and period | Results only. A correction is a new row with the next sequence number. |
| `audit_log` | admin or kunde change | Append-only. Column names only, never values. |

Removed on 2026-11-16: `termin` and `team_mitglied` (bookings go through Calendly) and `chat_nachricht` (chat assistant dropped).

## 2. Rules the database enforces

- **Ownership shape:** `kunde` > `projekt` > `wohnung` > `stromvertrag` > `abrechnung`. A `zaehler` must sit in the same Projekt as its Wohnung (composite key).
- **Login link:** `kunde.user_id` may only point at a login whose profile role is `kunde`, and that role is locked while linked. One login owns at most one Kunde.
- **Prices:** euro per kWh, `numeric`, never float. The check rejects values of 2 or more, so a ct/kWh value (27) is refused instead of stored. Money amounts are non-negative.
- **Tenants:** at most one open-ended contract per Wohnung, dated contracts cannot overlap (`startdatum` and `enddatum` are inclusive), end date needs a start date. Contracts without a start date are unfinished data.
- **Missing data (since `0002`, 2026-11-18):** imported rows may lack values that are filled in later from the dashboard. Nullable: Kunde `vorname`, `nachname`, `email`; Projekt `vertragsstatus`, `service_modell`, `unterschrift_auftrag` (defaults still apply to rows created through the API); Zähler `art`; Stromvertrag `vorname`, `nachname`, `service_modell`; Abrechnung `verbrauch_gesamt_kwh`, `pv_anteil_kwh`, `netzanteil_kwh`, `autarkie_quote`, `neuer_abschlag`. Address parts are each optional, but a set part must not be blank and a set PLZ has five digits. Every other check below still applies to values that are set. A Kunde without email cannot link a login; a Projekt without `vertragsstatus` stays locked.
- **Meters:** one Unterzähler per Wohnung. `art = unterzaehler` requires a Wohnung, every other art forbids one (a meter with unknown `art` may have either). D4D meter number and MeLo are globally unique. MeLo is 33 characters (DE plus 31), MaLo is 11 digits.
- **Invoices:** number format `AR-YYYY-XXX-ZZZZ-NNN` (umlauts allowed in `XXX`), unique. Period end after start, end reading not below start reading, `verbrauch_gesamt_kwh` equals end minus start, PV share plus grid share equals the total, `autarkie_quote` between 0 and 100. A contract with invoices cannot be deleted.
- **Audit log:** UPDATE, DELETE and TRUNCATE are blocked. No foreign keys, so entries outlive the rows they describe. `entitaet` covers kunde, projekt, wohnung, zaehler and stromvertrag.
- **Text limits:** `kunde_notiz` 2000.
- **No bank data:** no IBAN or account column exists anywhere (tested). SEPA stays with Qonto when it is built.

## 3. Access control

Authorization stays in the API (`requireRole()`, scoped by session user). The database adds a deny-all net because Supabase exposes `public` tables to the anon key by default:

1. RLS is enabled on all 8 tables with no policies.
2. Privileges on tables, sequences and functions are revoked from `anon` and `authenticated`, plus `USAGE` on schema `public`. Default privileges are revoked so future tables start closed.
3. `btree_gist` lives in the `extensions` schema, not `public`.

The API connects with a server-side database role (direct or pooler connection string). **The `service_role` key bypasses RLS and must never reach the browser.**

How the API scopes queries: `requireRole()` loads the role from `profile` and, for a kunde, the own `kunde.id`. Every route under `/api/projekte/:projektId` runs `projektAccess`, which answers 404 unless the Projekt belongs to that Kunde (admins pass). Services then filter every child row by that Projekt id.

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
- Removed from the earlier draft: `einladung`, `projekt_intern` (interne Notiz, D4D fees) and `projekt_dokument` (Reststromtarif upload). A landlord's login is linked to their Kunde by matching the verified email on first sign-in (`POST /api/konto/verknuepfen`).

## 6. Applying and testing

```bash
npm run db:local -w @d4d/api      # local Postgres 17 in Docker on port 54329: stand-ins, migrations, demo seed
npm run db:generate -w @d4d/api   # after editing src/db/schema, creates a new migration
npm run db:test -w @d4d/api       # throwaway Postgres 17: migrations, 139 assertions, drift check
DATABASE_URL=... npm run db:migrate -w @d4d/api   # apply to Supabase
```

`db:test` and `db:local` recreate `anon`, `authenticated`, `service_role` and `auth.users` with Supabase's permissive default grants, so the deny-all hardening is tested from the real starting point. Not covered: a real Supabase project (see open items).

Never edit an applied migration. Add a new one. `0001_hardening.sql` is hand-written and is not tracked by the Drizzle snapshot, so changes to triggers or exclusion constraints go in a new custom migration (`drizzle-kit generate --custom`). The 2026-11-16 revision regenerated `0000` because v1 had never been applied anywhere.

### Importing the "D4D Portal DB Schema" sheet

A one-time import of the sheet's real data (decided 2026-11-18). The tool in `apps/api/src/db/import/` never connects to a database; it renders a SQL script that a human runs in the Supabase SQL Editor.

1. Export every tab as CSV named like the tab (`kunde.csv`, `ZF_kunde.csv`, ...) into a directory **outside the repository**.
2. `npx tsx src/db/import/cli.ts plan <csv-dir> <review-dir>` (from `apps/api`): merges rows that appear in both the main tabs and the `ZF_` tabs (main tabs win, the other row only fills empty fields), proposes flat pairs, and writes `flat-pairs.csv`, `merged-rows.csv`, `dropped-values.csv` and `repeated-rows.csv`.
3. Review `flat-pairs.csv`. Rows with both `main_id` and `zf_id` are pairs; delete a row to reject a pair, or put two ids in one row to add one.
4. `npx tsx src/db/import/cli.ts sql <csv-dir> <review-dir>` writes `import.sql`.
5. Paste `import.sql` into the Supabase SQL Editor and run it. It checks that `0000` to `0002` are applied and that `kunde` is empty, lets Supabase generate every id with `gen_random_uuid()`, and runs in one transaction. A second run is refused.

Values that break a rule (unknown enum spellings, a USt-pflichtig flag without a valid USt-ID, totals that do not add up) are imported as NULL and listed in `dropped-values.csv`. The review directory holds customer data: delete it after the import.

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
