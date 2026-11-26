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
- **Audit log:** UPDATE, DELETE and TRUNCATE are blocked. No foreign keys, so entries outlive the rows they describe. `entitaet` covers kunde, projekt, wohnung, zaehler, stromvertrag and anmeldung (a sign-in, `aktion` anmelden, `entitaet_id` is the user id, added in `0004_audit_sign_in`).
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
npm run db:test -w @d4d/api       # throwaway Postgres 17: migrations, 148 assertions, drift check
DATABASE_URL=... npm run db:migrate -w @d4d/api   # apply to Supabase: follow Section 10 first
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

## 9. Indexes and query plans

Review of 2026-11-20 (issue #21). Every query in `apps/api/src/services/` and the two guard queries (`loadPrincipal`, `projektAccess`) ran with `EXPLAIN (ANALYZE, BUFFERS)` on a local Postgres 17 (`work_mem` 4 MB, the Supabase default) filled with synthetic data at roughly 50 times today's size: 2,003 Kunden, 5,004 Projekte, 100,006 Wohnungen, 110,008 Zähler, 200,006 Stromverträge, 200,000 Abrechnungen, 1,000,000 audit rows. Timings are the second (warm cache) run. The two "keyset page" rows use the query shape that issue #18 (cursor pagination) introduces: `WHERE (sort_key, id) < (cursor) ORDER BY sort_key DESC, id DESC LIMIT 50`.

| # | Query (route) | Plan before | Before | After | Index |
|---|---|---|---|---|---|
| 1 | `projektAccess` (every `/api/projekte/:id/*`) | index only scan `projekt_id_kunde_id_key` | 0.08 ms | 0.02 ms | none needed |
| 2 | `listProjekteOfKunde` (`GET /api/projekte`) | bitmap scan `projekt_kunde_id_idx`, counts via `wohnung_projekt_bezeichnung_key` and `zaehler_projekt_id_idx` | 0.15 ms | 0.08 ms | none needed |
| 3 | `listAllProjekte` (`GET /api/admin/projekte`), all rows | seq scan, hash join kunde, quicksort 5,004 rows, 2 count subplans per row | 31.5 ms | 28.7 ms | none helps: the time is the 10,008 count lookups, not the sort |
| 4 | admin Projekt list, keyset page (#18) | seq scan of all Projekte, top-N heapsort | 1.65 ms | 0.38 ms | **`projekt_updated_at_id_idx`**: backward index scan reads 50 rows instead of 4,954 |
| 5 | `listKunden` (`GET /api/admin/kunden`) | seq scan, quicksort 2,003 rows | 3.4 ms | 3.4 ms | none: `kunde (nachname, vorname)` was tried and saved 1.5 ms on a 2,000 row table, not worth a write cost |
| 6 | `listWohnungen` | bitmap scan `wohnung_projekt_bezeichnung_key`, sort 20 rows | 0.06 ms | 0.05 ms | none needed |
| 7 | `listZaehler` | bitmap scan `zaehler_projekt_id_idx`, sort 22 rows | 0.09 ms | 0.06 ms | none needed |
| 8 | `listStromvertraege` | `wohnung_projekt_bezeichnung_key` then `stromvertrag_wohnung_id_idx` per Wohnung | 0.14 ms | 0.14 ms | none needed |
| 9 | `listAbrechnungen` | as 8, then `abrechnung_stromvertrag_id_idx` per contract | 1.05 ms | 0.36 ms | none needed (the difference is cache warmth) |
| 10 | `listAuditForProjekt` (`LIMIT 200`) | bitmap scan `audit_log_projekt_idx` | 0.07 ms | 0.07 ms | none needed |
| 11 | audit keyset page (#18) | bitmap scan `audit_log_projekt_idx (projekt_id, at DESC)`, top-N sort of at most 200 rows | 0.05 ms | 0.04 ms | none needed: the id tiebreaker only sorts rows with an equal `at` |
| 12 | `uebersicht`: Projekte with Kunde | seq scan, hash join, quicksort 5,004 rows in memory | 3.0 ms | 2.8 ms | none needed |
| 13 | `uebersicht`: Kunden | seq scan | 0.15 ms | 0.16 ms | none needed |
| 14 | `uebersicht`: Wohnungen `ORDER BY bezeichnung` | seq scan, **external merge sort on disk** (6.5 MB) | 31.9 ms | 7.9 ms | **`wohnung_bezeichnung_idx`** |
| 15 | `uebersicht`: Zähler `ORDER BY art, created_at` | parallel seq scan, **external merge sort on disk** (2 x 7 MB) | 68.2 ms | 33.8 ms | **`zaehler_art_created_at_idx`** |
| 16 | `uebersicht`: Stromverträge `ORDER BY startdatum` | parallel seq scan, **external merge sort on disk** (2 x 9 MB) | 44.5 ms | 15.6 ms | **`stromvertrag_startdatum_idx`** |
| 17 | `loadPrincipal` (every request) | `profile` primary key, `kunde_user_id_unique` | 0.04 ms | 0.02 ms | none needed |
| 18 | `linkKundeByEmail` | `kunde_email_lower_key` | 0.01 ms | 0.02 ms | none needed |

Why each new index exists (migration `0003_list_sort_indexes`):

- **`projekt_updated_at_id_idx (updated_at, id)`:** sort key plus tiebreaker of the admin Projekt list. Without it every page of the keyset pagination reads and sorts the whole table, so page cost grows with the number of Projekte; with it a page reads only its own rows. It is ascending on purpose: the services sort `updated_at DESC`, which in Postgres means NULLS FIRST, and a backward scan of an ascending index gives exactly that. drizzle-kit's `.desc()` emits `DESC NULLS LAST`, which the planner cannot use for this order (checked: the plan keeps its Sort step). `db/tests/04_indexes.sql` guards this.
- **`wohnung_bezeichnung_idx`, `zaehler_art_created_at_idx`, `stromvertrag_startdatum_idx`:** the admin overview (`GET /api/admin/uebersicht`) loads these three tables whole, sorted. At review volume each sort spilled to disk; the indexes replace the sort with an ordered scan, 2.5 to 4 times faster. The three run in parallel, so the route's database time drops from about 68 ms to about 34 ms. To rule out a flattering row order, the gain was re-measured on physically shuffled copies of the tables: 48 to 15 ms, 66 to 30 ms and 30 to 11 ms.

Costs: one more B-tree per insert on four tables that are written by hand in the dashboard, not in bulk. Sizes at review volume: 216 kB, 696 kB, 3.4 MB and 1.4 MB.

What indexes cannot fix: the overview still sends every row of five tables to the API, and query 3 still runs two count subqueries per Projekt. Both grow linearly with data. The lasting fix is in the services (pagination from #18 or a scoped overview), not in the schema.

Existing indexes were also checked against the foreign keys: every foreign key already has a leading index (asserted in `db/tests/03_behaviour.sql`), so no foreign key index was missing.

To repeat the review: start a local database (`LOCAL_DB_PORT=54356 LOCAL_DB_NAME=d4d-idx-review npm run db:local -w @d4d/api`), fill it with `generate_series` inserts at the volumes above (synthetic only, never the sheet), `VACUUM ANALYZE`, then run each query twice under `EXPLAIN (ANALYZE, BUFFERS)`.

## 10. Deploying migrations

Nothing in this section has been run against Supabase by an agent. P1a6 runs these steps.

How `drizzle-kit migrate` decides what to run: it reads the newest row of `drizzle.__drizzle_migrations` and applies, in one transaction, every migration whose journal timestamp (`when` in `apps/api/drizzle/meta/_journal.json`) is larger than that row's `created_at`. It does not compare hashes. So a journal that does not know hand-applied migrations makes it re-run `0000` (which fails on existing tables), and a migration merged with a smaller `when` than one already applied is skipped silently. When rebasing a branch that adds a migration, check that its `when` is the largest in the journal.

### Step 1: check the journal on Supabase (read only)

In the Supabase SQL Editor:

```sql
SELECT to_regclass('drizzle.__drizzle_migrations') AS journal;
SELECT id, hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at;
SELECT is_nullable FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'kunde' AND column_name = 'email';   -- YES means 0002 is applied
```

Expected rows, if `0000` to `0002` were applied through `db:migrate`:

| id | hash (sha256 of the file) | created_at | file |
|---|---|---|---|
| 1 | `cc2aa34391c6f4c13a31a25ca284dcae697f255b0647779432dfa81cb7eaf3cd` | 1794922934686 | `0000_core_schema.sql` |
| 2 | `79fcdd4b0028a7cc6c1de9bffdbc3f0e73d9f33bb66a9044185b2f4a596c1d3f` | 1794922935187 | `0001_hardening.sql` |
| 3 | `008ba22664caefee861823e75082d830caf7e9ae5f75e2d232244b4f1fbdcd1c` | 1795010836444 | `0002_relax_for_import.sql` |

- **All three rows present:** go to Step 2.
- **Journal missing or empty, but the tables exist and `kunde.email` is nullable** (migrations were pasted into the SQL Editor): first confirm that the hardening migration `0001` also ran in full, because the backfill marks it as applied and Drizzle never runs it again:

  ```sql
  SELECT has_table_privilege('anon', 'public.kunde', 'SELECT') AS anon_reads,
         has_table_privilege('authenticated', 'public.kunde', 'SELECT') AS authenticated_reads;   -- false, false
  SELECT count(*) FROM pg_trigger WHERE tgname IN
    ('audit_log_no_change', 'audit_log_no_truncate', 'kunde_user_role_guard', 'profile_role_guard');   -- 4
  SELECT count(*) FROM pg_constraint WHERE conname = 'stromvertrag_no_overlap';                      -- 1
  ```

  If any answer differs, stop: run the missing parts of `0001_hardening.sql` first. If all match, record the three migrations, then go to Step 2. This only writes the bookkeeping table:

  ```sql
  CREATE SCHEMA IF NOT EXISTS drizzle;
  CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);
  INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES
    ('cc2aa34391c6f4c13a31a25ca284dcae697f255b0647779432dfa81cb7eaf3cd', 1794922934686),
    ('79fcdd4b0028a7cc6c1de9bffdbc3f0e73d9f33bb66a9044185b2f4a596c1d3f', 1794922935187),
    ('008ba22664caefee861823e75082d830caf7e9ae5f75e2d232244b4f1fbdcd1c', 1795010836444);
  ```

- **Anything else** (some rows missing, other hashes, `kunde.email` not nullable): stop and compare the live schema with the migration files before running anything.

### Step 2: apply pending migrations

From a checkout of the commit being deployed, with the connection string of the direct connection or the Supabase session pooler (port 5432; the transaction pooler on 6543 does not suit migrations):

```bash
DATABASE_URL='postgres://...' npm run db:migrate -w @d4d/api
```

Run it before the API code that needs the migration goes live. For `0003` the order does not matter, because indexes are additive and the old code runs unchanged with them. `0003` builds four indexes without `CONCURRENTLY` (drizzle-kit wraps all pending migrations in one transaction, which forbids it). Each `CREATE INDEX` takes a SHARE lock, held until the transaction commits: reads keep working, writes to `projekt`, `wohnung`, `zaehler` and `stromvertrag` wait until the end. That is milliseconds at today's size and about 100 ms in total at the review volume above. A `CREATE INDEX` also waits behind any long-running transaction on those tables, and dashboard writes queue behind it. So run it outside working hours, and cancel it (Ctrl+C) if it does not finish within seconds.

### Step 3: verify

```sql
SELECT created_at FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1;   -- 1795177297346 after 0003
SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname IN
  ('projekt_updated_at_id_idx', 'wohnung_bezeichnung_idx', 'zaehler_art_created_at_idx', 'stromvertrag_startdatum_idx');
```

### Automating it

- **Docker Compose (Hetzner):** the one-shot `migrate` service (`apps/api/Dockerfile` target `migrate`) runs `npx drizzle-kit migrate` and exits; `api` starts only after it succeeded. It reads the owner connection string from its own `.env.migrate`, so the owner credentials never reach the `api` container. Without that file it fails, and `api` does not start on an unmigrated database. See `docs/DOCKER.md`.
- **Render (dev API), optional:** a Pre-Deploy Command `cd apps/api && DATABASE_URL="$MIGRATION_DATABASE_URL" npx drizzle-kit migrate` would run after the build (dev dependencies are installed) and stop the deploy on failure while the old version keeps serving. Two catches: Render offers pre-deploy commands on paid instance types only, and the owner connection string would sit in the same environment as the running API, which `docs/RUNBOOK.md` Section 2.1 rules out. Until both are acceptable, keep running Step 2 by hand before merging a PR that adds a migration.
- **CI:** `npm run db:test -w @d4d/api` applies every migration file in order to a fresh Postgres on each PR, so a broken migration fails before merge. It does not exercise the journal ordering above.
