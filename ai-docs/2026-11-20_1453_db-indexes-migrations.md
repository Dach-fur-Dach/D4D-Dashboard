# Index review with EXPLAIN ANALYZE, four sort indexes, automated migrations

- **Date / time:** 2026-11-20 14:53
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 (side session of the backend roadmap coordinator, Wave 3)
- **Task given:** Issue #21: review every service query with `EXPLAIN (ANALYZE, BUFFERS)` on a local synthetic database, add the indexes it justifies (index-only schema change, approved by P1a6), extend `db/tests/`, document plans and timings in `docs/DATABASE.md`, and write a safe, documented path to apply migrations on deploy without touching Supabase.
- **Status:** Done (PR into `dev`). Nothing was run against Supabase.
- **Issues opened:** None

## 1. Summary
18 queries (all of `services/` plus the two guard queries) were measured on a local Postgres 17 at about 50 times today's volume (5,004 Projekte, 100k Wohnungen, 200k Stromverträge, 1M audit rows, synthetic). The per-Projekt routes were already well indexed (all below 1.1 ms). Migration `0003_list_sort_indexes` adds four indexes: `projekt (updated_at, id)` for the admin Projekt keyset page of #18 (1.65 to 0.38 ms), and `wohnung (bezeichnung)`, `zaehler (art, created_at)`, `stromvertrag (startdatum)` for the admin overview, whose whole-table sorts spilled to disk (32 to 8 ms, 68 to 34 ms, 44 to 16 ms). Docker Compose gets a one-shot `migrate` service that `api` waits for, and `docs/DATABASE.md` Section 10 has the Supabase steps for P1a6, starting with the Drizzle journal check.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/src/db/schema/projekt.ts` | modified | `projekt_updated_at_id_idx` |
| `apps/api/src/db/schema/objekt.ts` | modified | `wohnung_bezeichnung_idx`, `zaehler_art_created_at_idx`, `stromvertrag_startdatum_idx` |
| `apps/api/drizzle/0003_list_sort_indexes.sql`, `meta/0003_snapshot.json`, `meta/_journal.json` | added / modified | Generated with `db:generate` |
| `apps/api/db/tests/04_indexes.sql` | added | 9 assertions: definitions, and each route's ORDER BY runs without a Sort step |
| `apps/api/Dockerfile` | modified | `migrate` target (reuses the build stage, runs `drizzle-kit migrate` as `node`) |
| `docker-compose.yml` | modified | `migrate` service, `api` depends on its successful completion |
| `docs/DATABASE.md` | modified | Section 9 (plans, timings, reasons), Section 10 (deploy steps); assertion count 148 |
| `docs/DOCKER.md`, `docs/RUNBOOK.md` | modified | `migrate` service, `.env.migrate`, journal check |
| `ai-docs/2026-11-20_1453_db-indexes-migrations.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
A local database on port 54356 (`db:local` with `LOCAL_DB_PORT`) got synthetic volume from `generate_series` inserts in a scratch script (not committed). Every query was written as Drizzle sends it and run twice under `EXPLAIN (ANALYZE, BUFFERS)`; the warm run is reported. Candidate indexes were tried inside a rolled-back transaction first. Because the generated rows were physically ordered by some sort keys (correlation 1.0), the overview gains were re-measured on shuffled copies of the tables (still 2.5 to 3 times faster). drizzle-kit's `.desc()` emits `DESC NULLS LAST`, which cannot serve `ORDER BY updated_at DESC` (NULLS FIRST); this was confirmed with a plan that kept its Sort step, so the Projekt index is ascending and used by a backward scan. The test file checks exactly that with sorts and seq scans disabled. The migration was applied to the volume database through `drizzle-kit migrate` (the real deploy path) and through the new Compose `migrate` service.

The Drizzle migrator was read in `node_modules/drizzle-orm/pg-core/dialect.js`: it applies every migration whose journal `when` is above the newest `created_at` in `drizzle.__drizzle_migrations`, and the hash is the sha256 of the file. The journal backfill SQL in `docs/DATABASE.md` uses these values, and they match the rows `drizzle-kit migrate` wrote locally.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Four indexes only | Also `kunde (nachname, vorname)`, `projekt (kunde_id, created_at)`, `zaehler (projekt_id, art, created_at)` | Each saved 1.5 ms or less on small row counts; not worth a write cost |
| Ascending `projekt (updated_at, id)` | `.desc()` in Drizzle | Planner cannot use `DESC NULLS LAST` for `DESC` (NULLS FIRST) |
| Index the overview sorts | Change `uebersicht` to page or scope | `services/` belongs to #18 in this wave; documented as the lasting fix |
| `migrate` reads `.env.migrate` | Use `.env` or a `MIGRATION_DATABASE_URL` in `.env` | `api` reads all of `.env`, so the owner string would reach the API container |
| `migrate` target from the build stage | Separate slim stage with its own `npm ci` | Reuses the cached layer that already has dev dependencies and `drizzle/` |
| No Render pre-deploy command | Pre-deploy with the API's env | Paid plans only, and the owner string would sit next to the running API |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (no queries changed)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed (synthetic volume only, local passwords of the throwaway containers)
- [x] Schema change: index-only, approved by P1a6 in issue #21

## 7. How to test / verify
```bash
npm run typecheck                            # passes
npm run db:test -w @d4d/api                  # 148 assertions, no drift
TEST_DB_PORT=54346 npm test -w @d4d/api      # 221 tests: 220 pass, 1 todo (bug #15)
cp .env.example .env && docker compose build # passes (what CI runs)
```
`docker compose run --rm migrate` with a `.env.migrate` pointing at the local volume database applied cleanly; without the file it exits 1. `docker compose up -d --wait` (Compose 2.40) brought the whole stack up: `migrate` exited 0, then `api` became healthy and `https://localhost/api/health` answered `{"ok":true}`. `npm run lint -w @d4d/api` passes.

## 8. Open questions and TODOs
- **For P1a6:** before applying `0003` on Supabase, run the journal check in `docs/DATABASE.md` Section 10, Step 1. If `0000` to `0002` were pasted into the SQL Editor, backfill the journal first, otherwise `db:migrate` re-runs `0000` and fails.
- The admin overview still loads five whole tables and `GET /api/admin/projekte` still runs two count subqueries per Projekt (28 ms at review volume). Indexes cannot fix that; it needs pagination or a scoped overview in `services/`.
- Measurements are local and warm-cache. Supabase timings will differ (network round trip, colder cache).
- The Render pre-deploy command is not set up (paid plan, owner credentials next to the API). Render migrations stay manual.
- When a branch with a migration is rebased, its journal `when` must stay the largest, or `drizzle-kit migrate` skips it silently. Nothing checks this automatically yet.
- The read-gate hook resolves paths against the main checkout (same finding as earlier logs). Sibling PRs (#13, #14, #16, #29) merged during the session, so the main checkout's newest log entries had to be read too.

## 10. Security review result
The `security-reviewer` subagent found nothing high or critical: no secrets or real data, and the owner string reaches neither the `api` container nor the image (`.env*` is in `.gitignore` and `.dockerignore`). Fixed after the review:
- **Medium:** the journal backfill in `docs/DATABASE.md` Section 10 only proved `0000` and `0002` ran, yet also marks `0001_hardening` as applied. It now first checks the `anon`/`authenticated` table privileges, the four guard triggers and the overlap constraint (checked locally: false, false, 4, 1). The reviewer's schema `USAGE` check was left out, because PUBLIC keeps `USAGE` on `public` in Postgres 15+, so it reads true even after `0001`.
- **Low:** the lock wording was corrected (SHARE locks held until commit, writes wait, can queue behind long transactions), and the doc now says to run it outside working hours.
- **Low / info:** `docs/DOCKER.md` now says that the exited `migrate` container exposes the owner string to the `docker` group, that every `up` runs pending migrations (review each migration in its PR), that the `migrate` image must not be pushed or reused, and the Linux `host-gateway` note.

Left open: no `lock_timeout` is set in the migration path (drizzle-kit has no option for it, and `0003` is too small to matter).

## 9. Review focus
1. `docs/DATABASE.md` Section 10: the journal backfill SQL, before it is run on Supabase.
2. `docker-compose.yml` and `apps/api/Dockerfile`: `api` now depends on `migrate`, so a missing `.env.migrate` stops the stack on purpose.
3. `apps/api/db/tests/04_indexes.sql`: the plan assertions run with sorts and seq scans disabled.
