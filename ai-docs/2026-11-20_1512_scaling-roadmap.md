# Scaling plan and backend roadmap

- **Date / time:** 2026-11-20 15:12
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 (side session of the backend roadmap coordinator)
- **Task given:** Implement issue #34: write `docs/SCALING.md` (current capacity, horizontal and vertical scaling, load balancing options, incidents, rate limiting, Redis as a future option with triggers, background jobs) and `docs/ROADMAP.md` (done, in progress, next steps in order, mapped to the seven backend competencies). Docs only. Redis is not built now: put API-level rate limiting (#35) and cheaper optimizations first. Ground every claim about today's system in a file.
- **Status:** Done (PR into `dev`)
- **Issues opened:** None

## 1. Summary
Two new documents and one link line. `docs/SCALING.md` describes today's capacity from the code (one process, pool of 10, about 34 ms per database round trip, per-process rate limit on two routes, `no-store` everywhere, unused Redis container), derives an estimated ceiling of about 100 RPS per process from pool size and round-trip time, and names co-location of API and database as the largest lever. Every future step has a trigger. `docs/ROADMAP.md` lists the merged PRs, the open work, and ten next steps with the reason for their order. `docs/ARCHITECTURE.md` links both.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `docs/SCALING.md` | added | Sections 1 to 8 as in issue #34 |
| `docs/ROADMAP.md` | added | Done, in progress, ordered next steps, competency mapping |
| `docs/ARCHITECTURE.md` | modified | One line linking both documents |
| `ai-docs/2026-11-20_1512_scaling-roadmap.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
Read the files named in the issue: `apps/api/src/server.ts`, `app.ts`, `config.ts`, `db/client.ts`, `http/middleware.ts`, `http/guards.ts`, `auth/token.ts`, `auth/principal.ts`, `services/uebersicht.ts`, `docker-compose.yml`, `Caddyfile`, `apps/api/Dockerfile`, and `docs/DATABASE.md`, `RUNBOOK.md`, `DOCKER.md`, `THREAT-MODEL.md`, `API.md`, plus the bodies of issues #19, #32, #33, #35. Each statement about today's system cites its file. Grepped `apps/api/src` for named prepared statements, `SET`, advisory locks and `LISTEN` (none found) to support the claim that Supavisor transaction mode is safe for this code.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Capacity numbers as arithmetic labelled "estimate" | Leave capacity blank until #19 merges | The pool and round-trip numbers are in the code and decisions; the estimate gives the reviewer something to check against the k6 baseline |
| #19 baseline as a marked placeholder | Copy numbers from the open #19 branch | #19 is not merged; unmerged numbers could change |
| Co-location first among the cheaper steps | Cache first | At 34 ms per round trip three sequential queries use half the budget; a cache does not remove the guard queries without an auth change |
| In-process principal cache and query batching flagged as needing approval | Recommend them plainly | Both change how `requireRole()` resolves the principal (`AGENTS.md` Section 7) |
| Background job alternatives listed, BullMQ kept as the locked choice | Recommend pg-boss | Deviating from `AGENTS.md` Section 5 needs a decision entry, not a doc recommendation |

## 5. Deviations from docs
None in substance. `docs/ARCHITECTURE.md` states the performance target "with Redis caching"; `docs/SCALING.md` treats Redis as a future option per P1a6's decision of 2026-11-20 (relayed by the coordinator). No `docs/DECISIONS.md` entry records that deferral yet.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (no queries)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
```bash
bash scripts/check-pr.sh origin/dev HEAD    # commit format, em dashes, log entry: the CI checks
```
Check the cited files against the statements in `docs/SCALING.md` Section 1 and 2.1. `npm run typecheck` not run: no code changed. The `security-reviewer` subagent was not run: no routes, queries or auth code changed.

## 8. Open questions and TODOs
- **For P1a6:** record the Redis deferral in `docs/DECISIONS.md` (the architecture text still says "with Redis caching").
- **For P1a6 / #5:** decide the region early. Hetzner has no Irish location and Supabase runs in eu-west-1; the 20 to 30 ms between Germany and Ireland is a typical value, not measured here.
- Replace the placeholder in `docs/SCALING.md` Section 1.4 once #19 merges.
- Not verified: Supabase connection limits per plan (left to the console on purpose), Render autoscaling plan requirements (marked **[paid]**), the Caddy `dynamic a` snippet (not run), and the memory estimate in Section 7.4.
- Where the 34 ms round trip was measured from is not recorded in the 2026-11-18 entry.
- The read-gate hook resolved paths against the main checkout again (same finding as earlier logs); the main checkout's copies were read.
- The GitHub API rate limit was hit during research (shared across parallel sessions).

## 9. Review focus
1. `docs/SCALING.md` Section 1.3: the latency and throughput estimate from pool size and round-trip time.
2. Section 2.3: the claim that Supavisor transaction mode is safe for this code base.
3. `docs/ROADMAP.md` Section 3: the order, especially the early region decision inside step 10.
