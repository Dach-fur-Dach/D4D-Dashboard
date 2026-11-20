# D4D Portal: Backend roadmap

What is done, what is in progress, and what comes next, in order, with the reason for the order. Written 2026-11-20 (issue #34). Each step is mapped to the seven backend competencies in Section 4. Scaling details are in `docs/SCALING.md`.

Repository: `Dach-fur-Dach/D4D-Dashboard`. All work lands in `dev` through pull requests (`AGENTS.md` Section 11).

## 1. Done

| PR | What it added | Where to look |
|---|---|---|
| [#7](https://github.com/Dach-fur-Dach/D4D-Dashboard/pull/7) | CI runs the API integration tests and the SQL schema tests | `.github/workflows/`, `ai-docs/2026-11-20_1143_ci-run-api-tests.md` |
| [#12](https://github.com/Dach-fur-Dach/D4D-Dashboard/pull/12) | ESLint for the API, Node version pin, Dependabot | `ai-docs/2026-11-20_1240_api-tooling.md` |
| [#13](https://github.com/Dach-fur-Dach/D4D-Dashboard/pull/13) | Stack decision (Express 5, Drizzle, Zod), STRIDE threat model, runbook | `docs/DECISIONS.md` 2026-11-20, `docs/THREAT-MODEL.md`, `docs/RUNBOOK.md` |
| [#14](https://github.com/Dach-fur-Dach/D4D-Dashboard/pull/14) | Dockerfiles and the Compose stack (api, web, redis, caddy) | `docker-compose.yml`, `Caddyfile`, `docs/DOCKER.md` |
| [#16](https://github.com/Dach-fur-Dach/D4D-Dashboard/pull/16) | Authorization matrix test: every route against every principal | `apps/api/test/authz-matrix.test.ts` |
| [#20](https://github.com/Dach-fur-Dach/D4D-Dashboard/pull/20) | `Authored-By` trailer rule, enforced by the commit-msg hook and CI | `scripts/check-commit-message.sh`, `AGENTS.md` Section 10 |
| [#29](https://github.com/Dach-fur-Dach/D4D-Dashboard/pull/29) | Structured JSON logs (pino) with request ids and redaction | `apps/api/src/http/logger.ts`, `requestLog` in `apps/api/src/http/middleware.ts` |
| [#30](https://github.com/Dach-fur-Dach/D4D-Dashboard/pull/30) | OpenAPI 3.1 from Zod, `/api/v1` with `/api` as a deprecated alias, keyset pagination, error catalogue | `apps/api/src/openapi/`, `docs/API.md` |
| [#31](https://github.com/Dach-fur-Dach/D4D-Dashboard/pull/31) | `EXPLAIN ANALYZE` review of every query, four sort indexes, the Compose `migrate` service | `docs/DATABASE.md` Sections 9 and 10 |

## 2. In progress

| Issue | What | Status on 2026-11-20 |
|---|---|---|
| [#19](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/19) | Synthetic load seed, k6 scripts, no-cache baseline in `docs/PERFORMANCE.md` | Open, waiting for P1a6 |
| [#35](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/35) | API-level rate limiting without Redis | Open, being worked on |
| [#36](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/36) | Security fixes: kunde view (O4), Zähler probe (#15), routing cookie (O3), web headers (O8) | Open, being worked on |
| [#37](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/37) | Test coverage: API gaps, CI gate, web unit tests, testing docs | Open, being worked on |
| [#34](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/34) | This roadmap and `docs/SCALING.md` | This PR |

## 3. Next steps, in order

The order follows one rule: **protect the live system first, then make it correct, then make it observable, then make it fast.** `dev` deploys to a public URL with real customer data (`docs/DECISIONS.md` 2026-11-18), so security and abuse protection come before performance work.

| # | Step | Issue | Why at this position | Trigger or done when |
|---|---|---|---|---|
| 1 | Rate limiting | [#35](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/35) | Today only two routes are limited, per process (`rateLimit()` in `apps/api/src/http/middleware.ts`, threat model O5). A public API with real data and no general limit is the cheapest open attack. Needs no infrastructure | 429 with `Retry-After` on every limited route; tests pass |
| 2 | Security fixes | [#36](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/36) | Medium items from `docs/THREAT-MODEL.md` Section 5 that are exposed on the live deployment today | The listed O-items closed in the threat model |
| 3 | Test coverage | [#37](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/37) | Steps 5 to 8 change services and request handling. A coverage gate first makes those refactors safe | CI fails below the agreed coverage |
| 4 | Sentry and health checks | [#32](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/32) | Without error tracking and a readiness check, the steps after this one cannot be watched in production. Readiness is also the prerequisite for several replicas behind Caddy (`docs/SCALING.md` Section 2.2) | `/health/live`, `/health/ready`; Sentry off without a DSN |
| 5 | Transactions | [#33](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/33) | Multi-write operations must be all or nothing before load makes races likely, and before a cache is added: invalidation is only correct when the write it follows is atomic | Every multi-write operation in one transaction, with rollback tests |
| 6 | Web client on `/api/v1` | None yet | Step 2 of the deprecation plan in `docs/API.md` Section 2. Small, but it unblocks removing `/api`, and the web client is the only caller of the alias (`BASE` in `apps/web/src/lib/api/http.ts`) | No `/api` traffic left in the request log |
| 7 | Redis cache | None yet | Only when a trigger in `docs/SCALING.md` Section 7.1 fires. Before it come the cheaper steps of Section 5 there: API next to the database, the two heavy admin queries, an in-process principal cache | A trigger has fired; the k6 before and after runs in `docs/SCALING.md` Section 7.5 |
| 8 | Background worker | None yet | Only when the first job exists (PDF statement, email, aggregation). BullMQ if Redis exists by then, otherwise cron or pg-boss with a decision entry (`docs/SCALING.md` Section 8) | First job runs outside a request, with retries and audit rows |
| 9 | Load report | Follows [#19](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/19) | Compares the #19 baseline with the system after steps 1 to 8 against the 300 RPS, p95 below 200 ms target. Comes late because it measures the result of everything above | Report in `docs/PERFORMANCE.md` with the same scripts and data as the baseline |
| 10 | Production hosting | [#5](https://github.com/Dach-fur-Dach/D4D-Dashboard/issues/5) | The move itself comes last, once the stack is protected, observable and measured. **One part must be decided early:** which region the API and Supabase run in. With about 34 ms per database round trip the target cannot be met (`docs/SCALING.md` Sections 1.3 and 5.1), so that choice shapes steps 7 and 9 | Production deploys from `main` per `docs/RUNBOOK.md` Section 2.2 |

## 4. Mapping to the seven backend competencies

| Competency | Done | Next |
|---|---|---|
| **Architecture** | Stack decision with criteria (#13); versioned API with a stable contract (#30); Compose topology (#14) | Hosting and region decision (step 10); scaling plan (`docs/SCALING.md`) |
| **Tools** | CI for tests (#7); ESLint, Node pin, Dependabot (#12); Docker (#14); commit and log enforcement (#20) | k6 load tooling (#19); Sentry (step 4) |
| **API** | OpenAPI from Zod, `/api/v1`, pagination, error catalogue (#30) | Rate-limit headers (step 1); web client on `/api/v1` and removal of the alias (step 6) |
| **Stateful backends** | Schema and indexes reviewed with `EXPLAIN ANALYZE`, migrations automated (#31) | Transactions (step 5); Redis cache and shared rate limit (step 7); job queue (step 8) |
| **Maintainability** | Structured logs with request ids (#29); runbook (#13); session logs and decisions on record | Coverage gate (step 3); readiness and error tracking (step 4) |
| **Security** | Threat model (#13); authorization matrix for every route (#16); log redaction (#29) | Rate limiting (step 1); security fixes (step 2); Redis hardening before its first use (`docs/THREAT-MODEL.md` 3.5) |
| **Performance** | Query review and sort indexes (#31); one-request admin overview (`docs/DECISIONS.md` 2026-11-18) | Baseline (#19); co-location and cheaper steps (`docs/SCALING.md` Section 5); cache (step 7); load report (step 9) |

## 5. Keeping this file current

When a step merges, move it to Section 1 with its PR number. When a step is dropped or reordered, say why in the same PR. Decisions that change the plan belong in `docs/DECISIONS.md`, not only here.
