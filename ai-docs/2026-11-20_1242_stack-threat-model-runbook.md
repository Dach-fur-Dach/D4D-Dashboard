# Stack decision, STRIDE threat model and runbook

- **Date / time:** 2026-11-20 12:42
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 (side session of the backend roadmap coordinator, Wave 1b)
- **Task given:** Implement issue #9: a `docs/DECISIONS.md` entry justifying Express, Drizzle and Zod against alternatives; `docs/THREAT-MODEL.md` with STRIDE per component and the OWASP API Security Top 10 (2023) mapped to controls; `docs/RUNBOOK.md` for deploy, rollback, secret rotation and Supabase point-in-time recovery. Docs only, every control grounded in a file or test.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
Added the stack justification entry (Express 5 vs Fastify, NestJS, Hono; Drizzle vs Prisma; Zod vs class-validator and Valibot) on top of `docs/DECISIONS.md`. Wrote `docs/THREAT-MODEL.md` with STRIDE tables for web, API, Supabase Auth, Postgres and the planned Redis, worker and Caddy, an OWASP API Top 10 table where each row points at a file or a named test, and ten open items (O1 to O10). Wrote `docs/RUNBOOK.md` with concrete deploy, rollback, rotation and restore steps, marking console, paid and planned steps. No code changed.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `docs/DECISIONS.md` | modified | New entry "Backend stack justified: Express 5, Drizzle, Zod" on top |
| `docs/THREAT-MODEL.md` | added | STRIDE per component, OWASP API Top 10 table, open items |
| `docs/RUNBOOK.md` | added | Deploy, rollback, secret rotation, PITR restore and verification |
| `ai-docs/2026-11-20_1242_stack-threat-model-runbook.md` | added | This log |
| `AI_LOGS.md` | modified | Index row |

## 3. How it was implemented
Read `apps/api/src/app.ts`, `config.ts`, `server.ts`, `deps.ts`, `auth/token.ts`, `auth/principal.ts`, `http/guards.ts`, `http/middleware.ts`, `http/errors.ts`, all routes, `validation/*`, the services for projekt, kunde, audit, zaehler and wohnung, `db/client.ts`, `drizzle/0001_hardening.sql`, `db/tests/01_constraints.sql` and `02_security.sql`, the test names in `test/api.test.ts`, `scripts/check-routes.sh`, the workflows, and on the web side `middleware.ts`, `lib/session.ts`, `lib/api/http.ts`, `lib/api/supabase-auth.ts`, `next.config.ts` and the login redirect check. Each control in the threat model cites one of these or a test by its exact name.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Redis, worker and Caddy get STRIDE rows marked "planned" with required controls | Leave them out | The issue lists them; the rows become requirements for #8 |
| Open items numbered O1 to O10 with a severity | Plain list | Easier to reference from issues and PRs |
| Revert commits in the runbook use `:bug: fix(...)` | `:rewind:` | The commit-msg hook only accepts the gitmojis in AGENTS.md Section 10 |

## 5. Deviations from docs
None. The threat model records one existing deviation as open item O4: `GET /api/projekte/:id` returns `vertragsstatus` to kunden, while `docs/ARCHITECTURE.md` says it is hidden.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (no queries)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed (runbook SQL returns counts only)
- [x] No schema change

## 7. How to test / verify
Docs only. Check that every file and test name cited in `docs/THREAT-MODEL.md` exists (`grep -n "<test name>" apps/api/test/api.test.ts`). No em dashes: `scripts/check-pr.sh origin/dev HEAD` passes. `npm run typecheck` not run: no code changed.

## 8. Open questions and TODOs
- Console menu names and plan limits for Render, Vercel and Supabase are written from knowledge as of November 2026, not checked in the consoles. In particular: whether Render turns off auto-deploy after a rollback, Vercel Hobby rollback limits, and whether "Restore to a new project" is offered on this Supabase plan.
- The performance comparison in the stack entry is an estimate; no k6 run exists.
- The PITR restore was not drilled. The runbook's verification SQL was not run against Supabase.
- Open items O1 to O10 in the threat model need owners and issues, especially O1 (admin TOTP) and O2 (public sign-ups), which affect the live dev deployment with real data.
- The Hetzner steps assume service names and paths that #8 will define.
- The read-gate hook resolves required docs from the main checkout (`CLAUDE_PROJECT_DIR`), not the worktree, so it demanded the main checkout's newest ai-docs entry (from PR #7, not on `dev` yet). Reading the main checkout copies satisfied it.

## 9. Review focus
1. `docs/THREAT-MODEL.md` Section 5: severities and whether O4 needs a `needs-decision` issue.
2. `docs/RUNBOOK.md` Sections 4 and 5: steps that rely on console labels and paid plans.
3. The stack entry's performance claim.
