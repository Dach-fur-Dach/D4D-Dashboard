# Table-driven authorization matrix test for the API

- **Date / time:** 2026-11-20 12:43
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 (started by the Wave 1 coordinator session)
- **Task given:** Issue #10 (Wave 1c): an authorization matrix test with every API route times five principals (anonymous, kunde A, kunde B as another landlord, admin at aal1, admin at aal2), 404 for another landlord's ids, refused writes change nothing, and a guard that fails when a registered route is missing from the table. Test files only; open a `bug` issue instead of fixing `src/` if a case shows an API bug.
- **Status:** Done
- **Issues opened:** None (no case showed an API bug)

## 1. Summary
`apps/api/test/authz-matrix.test.ts` calls all 31 registered routes as each of the five principals (155 cases), plus 9 cases where kunde B or an admin uses ids that belong to another Projekt, plus a coverage guard. Every case passes against the current API, so no route was marked `todo`. The test runs in a database of its own (`test/isolated-db.ts`), because `node --test` runs test files in parallel and the matrix makes real writes that would race the counts and the audit order that `api.test.ts` asserts.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/test/authz-matrix.test.ts` | added | 155 matrix cases, 9 cross-id cases, coverage guard |
| `apps/api/test/isolated-db.ts` | added | Creates, migrates and seeds a separate database in the test container, drops it after |
| `ai-docs/2026-11-20_1243_authz-matrix-test.md` | added | This log |
| `AI_LOGS.md` | modified | Index row |

## 3. How it was implemented
`ROUTES` lists each route as `METHOD /path` with the expected outcome per principal and a `call()` that prepares a fresh target owned by kunde A (a new Wohnung for DELETE, an ended Stromvertrag for anonymisieren, and so on), so each principal's request meets the same state. Four presets cover most routes: `projektScoped` (401, 2xx, 404 for kunde B, `mfa_required` for admin aal1, 2xx), `adminOnly`, `ownKunde` (the session's own data, so kunde B succeeds on its own record) and `everyone` (public). A 404 must carry `not_found`, an aal1 admin must get 403 `mfa_required`. For every refused request, an md5 digest over all rows of `auth.users`, `profile`, `kunde`, `projekt`, `wohnung`, `zaehler`, `stromvertrag`, `abrechnung` and `audit_log` must be the same before and after.

The cross-id block sends kunde A's Wohnung, Zähler and Stromvertrag ids under kunde B's own Projekt (404, nothing changed), checks that kunde A's Projekt answers kunde B exactly like a random uuid, and that an admin anonymising a contract under the wrong Projekt gets 404.

The guard walks Express 5's `app.router.stack`, collects `METHOD prefix+path` for every route layer, and compares the sorted list with `ROUTES`. A router mounted at any path other than `/` or `/api` throws, so a new mount cannot slip past. Checked by hand: removing one row from `ROUTES` makes the guard fail.

`createIsolatedDatabase()` runs `create database` on the container that `run.sh` started, applies `db/setup.sql` without the cluster-wide `CREATE ROLE` lines, runs the Drizzle migrations with `drizzle-orm`'s migrator, runs the normal seed (`src/db/seed.ts`) against it, and drops the database in `after()`. The matrix confirms the seeded logins' emails, like real Supabase accounts, so `POST /konto/verknuepfen` reaches its own "already registered" check (409).

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Separate database per matrix run | `--test-concurrency=1` in `run.sh`; only non-mutating cases | `run.sh` is also changed by PR #7, a flag there would conflict; skipping successful writes would leave the 2xx column untested |
| Fresh fixture per call, inserted with Drizzle | One shared fixture | DELETE and anonymise consume their target; a fresh one keeps every principal's call independent |
| Guard walks the live Express router | Parse `routes/*.ts` | Template paths (`${P}`) and conditional mounts (demo) make parsing fragile; the router is the truth |
| Demo routes in the matrix | Leave them out | They are registered when `DEMO_LOGINS=true` (tests, local), so the guard sees them; production refuses that flag |
| Zähler create with a foreign `wohnungId`: assert "same answer as a missing Wohnung" (409 `in_use`) | Assert 404 as the issue text says | The composite foreign key answers foreign and missing ids identically, so nothing can be probed; a 404 would be a behavior change in `src/` |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (no queries in `src/`; the test checks this for every route)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed (synthetic seed, `.test` emails, the local test secret that `api.test.ts` already uses)
- [x] No schema change

## 7. How to test / verify
```bash
npm run typecheck                          # passes (src only, as configured)
TEST_DB_PORT=54341 npm test -w @d4d/api    # 196 tests pass: 31 existing, 155 matrix, 9 cross-id, 1 guard
```
Run twice, both green. The test files themselves were typechecked with a scratch tsconfig that includes `test/` (no errors), because `apps/api/tsconfig.json` only includes `src`.

## 8. Open questions and TODOs
- `npm run typecheck` does not cover `apps/api/test/`. Adding `test` to the API tsconfig (or a `tsconfig.test.json`) would catch type errors in tests; left out because it is a config change outside this issue.
- `POST /projekte/:id/zaehler` with another Projekt's `wohnungId` answers 409 `in_use`, not 404. Not a leak (a random id gets the same answer), but the code reads oddly for the client. Decide whether it should become 404.
- `POST .../anonymisieren` gives kunde B 403, not 404, because the role check runs before the ownership check. Kunde A gets the same 403, so nothing can be probed.
- The Claude Code hooks resolve paths against `CLAUDE_PROJECT_DIR`, which is the main checkout, not the session's worktree. In this worktree session the read gate only counted reads of the main checkout's copies (whose newest log entry is the unmerged `ci-run-api-tests`), and the stop hook reported a missing log although this entry existed in the worktree. Hook fix (use `git rev-parse --show-toplevel` of the working directory) is outside this issue.
- The matrix covers status codes and "nothing changed". It does not check response bodies for fields a kunde must not see (for example `vertragsstatus`, see the 2026-11-18 sheet import log).

## 9. Review focus
1. The expected outcome per route in `ROUTES`, above all `ownKunde` for `/kunde` and `/projekte` (kunde B succeeds there on its own data, by design).
2. `isolated-db.ts`: it creates and drops a database next to the main test database in the throwaway container.
3. The guard's `mountPath()`: only `/` and `/api` are known mounts.
