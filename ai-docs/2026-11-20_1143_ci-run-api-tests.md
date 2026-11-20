# CI runs the API integration tests and the SQL schema tests

- **Date / time:** 2026-11-20 11:43
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Backend roadmap Wave 0: CI runs `npm test -w @d4d/api` and the `db:test` SQL tests on GitHub runners, with coverage via `--experimental-test-coverage`. Also draft the Wave 0 and Wave 1 issue list for the human.
- **Status:** Done (PR into `dev`; the issue list is drafted in the chat and not created yet)
- **Issues opened:** None

## 1. Summary
CI only typechecked and built the web app, so the 31 API integration tests and the 139 SQL assertions never ran on a PR. A new `api-tests` job in `ci.yml` runs both on every PR and on pushes to `main`, and prints a coverage table for `apps/api/src` (93.7 % lines, 83.1 % branches locally). `test/run.sh` now forwards extra flags to the Node test runner, so no `package.json` change was needed.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `.github/workflows/ci.yml` | modified | New `api-tests` job |
| `apps/api/test/run.sh` | modified | Forwards `"$@"` to `tsx --test`; usage comment names `TEST_DB_PORT` |
| `ai-docs/2026-11-20_1143_ci-run-api-tests.md` | added | This log |
| `AI_LOGS.md` | modified | Index row |

## 3. How it was implemented
The job checks out, runs `npm ci`, pulls `postgres:17` once, then runs `npm run db:test -w @d4d/api` (throwaway container, migrations, SQL assertions, drizzle drift check) and `npm test -w @d4d/api -- --experimental-test-coverage --test-coverage-include="src/**"` (throwaway seeded container on port 54339, which is free on a runner). It is a separate job from `check`, so a slow Docker step does not delay the typecheck result. Both scripts already use only `docker` and `npx`, which GitHub's Ubuntu runners have.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Forward flags through `run.sh` | A `test:coverage` script in `package.json` | Avoids a protected `package.json` change for one flag |
| Coverage report only, no threshold | Fail under a minimum | No agreed number yet; can be added once the authz matrix tests land |
| Separate job | Extra steps in `check` | Runs in parallel, failures are easier to read |
| `--test-coverage-include="src/**"` | Default (all files) | Keeps test files and `node_modules` out of the table |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (no queries)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed (tests use the synthetic seed and local passwords only)
- [x] No schema change

## 7. How to test / verify
```bash
npm run typecheck                    # passes
npm run db:test -w @d4d/api          # 139 assertions, no drift
TEST_DB_PORT=54346 npm test -w @d4d/api -- --experimental-test-coverage --test-coverage-include="src/**"   # 31 pass, coverage table
```
All three ran locally on Node 26 with Docker Desktop. The CI run on the PR is the check for Node 22 on Ubuntu.

## 8. Open questions and TODOs
- `--test-coverage-include` needs Node 22.5 or newer; `setup-node` with `22` resolves to the latest 22.x, so this holds, but `engines` and `.nvmrc` are still missing (Wave 1 tooling issue).
- No coverage threshold yet.
- Low coverage spots worth a test: `services/zaehler.ts` (60 % lines), `services/stromvertrag.ts`, `services/kunde.ts`.

## 9. Review focus
1. `ci.yml` `api-tests` job: it must pass on the PR before the Wave 1 sessions start.
