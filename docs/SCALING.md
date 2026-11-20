# D4D Portal: Scaling plan

How the API handles high traffic, how it scales out and up, how load is balanced, and when Redis becomes worth adding. Written 2026-11-20 (issue #34). Plan only: nothing in this document is built unless a section says so.

Two rules for reading it:

- Every statement about **today's system** names the file it comes from. If the file changes, the statement may be stale.
- Every **future step** names its trigger: a measured number or an event. A step without its trigger having fired is not work to do yet.

The target is the one in `docs/ARCHITECTURE.md` Section 2: 300 requests per second on read-heavy routes at p95 below 200 ms, measured with k6 against a no-cache baseline. Redis is not part of the current plan (P1a6, 2026-11-20). Section 7 describes it as a future option with triggers; Sections 5 and 6 list the cheaper steps that come first.

## 1. Current capacity

### 1.1 What runs today

| Piece | Today | Source |
|---|---|---|
| API processes | One Node process, one `app.listen()`, no cluster module | `apps/api/src/server.ts` |
| Dev hosting | One Render Web Service (API), Vercel (web), both built from `dev`. Render free tier sleeps when idle | `docs/DECISIONS.md` 2026-11-18, `docs/RUNBOOK.md` Section 2.1 |
| Planned hosting | Docker Compose with one `api` service, one `web`, `redis`, `caddy` and the one-shot `migrate` | `docker-compose.yml`, `docs/DOCKER.md` |
| Reverse proxy | Caddy with a single upstream `api:4000`, no `lb_policy`, no active health check | `Caddyfile` |
| Database | Supabase Postgres, Drizzle over `node-postgres`, pool `max: 10`, no connection or statement timeout set | `apps/api/src/db/client.ts` |
| Round trip to the database | About 34 ms per round trip, measured on 2026-11-18. Where the client ran was not recorded | `docs/DECISIONS.md` 2026-11-18 ("Supabase sign-in wired into the web app") |
| Rate limiting | In-memory token buckets per process on every API route, keyed by verified user id or client IP: 300 per minute in general, 30 per 15 min on `POST /konto/verknuepfen` and `POST /demo/login`, 600 per minute on the docs routes, at most 10,000 tracked clients per policy (`docs/API.md` Section 4) | `rateLimits()` in `apps/api/src/http/rate-limit.ts`, applied in `app.ts` |
| Body size | JSON bodies capped at 100 kB | `apps/api/src/app.ts` |
| Caching | None. Every response carries `Cache-Control: no-store` | `securityHeaders` in `apps/api/src/http/middleware.ts` |
| Redis | A `redis:7.4-alpine` container with default settings, no volume, no password. Nothing uses it | `docker-compose.yml`, `docs/DOCKER.md`, `docs/THREAT-MODEL.md` 3.5 |
| Health | `GET /health` answers `{ ok: true }` without touching the database | `apps/api/src/app.ts`, Docker `HEALTHCHECK` in `apps/api/Dockerfile` |
| Shutdown | On `SIGTERM`/`SIGINT`: `server.close()`, then `pool.end()`. No forced timeout | `apps/api/src/server.ts` |

### 1.2 Cost of one request

Every authenticated request does this before its handler runs (`apps/api/src/http/guards.ts`):

1. Verify the JWT. With `SUPABASE_JWKS_URL` set, `jose`'s `createRemoteJWKSet` fetches the key set once and keeps it in process memory, so this is CPU only on the hot path (`apps/api/src/auth/token.ts`).
2. `loadPrincipal`: one query on `profile` joined to `kunde` (`apps/api/src/auth/principal.ts`).
3. On `/projekte/:projektId/*`: `projektAccess`, one more query (`apps/api/src/http/guards.ts`).
4. The handler's own query or queries in `apps/api/src/services/`.

So a landlord reading one list under a Projekt costs three sequential database round trips. The admin overview (`GET /admin/uebersicht`) costs the principal query plus five queries in parallel (`apps/api/src/services/uebersicht.ts`).

### 1.3 What that means for the target (estimate, not a measurement)

Two limits follow from the numbers above. Both are arithmetic, not k6 results.

- **Latency floor.** Three sequential round trips at 34 ms are about 100 ms before any query work. That leaves about 100 ms of the 200 ms p95 budget. If the API runs far from the database, the target is lost on network distance alone.
- **Throughput ceiling per process.** A pool of 10 connections, each held for about one round trip per query, completes at most about 10 / 0.034 s ≈ 290 queries per second. At three queries per request that is roughly 100 requests per second per process, well below 300. Requests beyond that wait in the pool queue, and since `connectionTimeoutMillis` is not set (`apps/api/src/db/client.ts`), they wait without limit.

Both limits shrink with the round-trip time. With the API in the same region as the database (1 to 2 ms per round trip, typical for one cloud region), the same pool completes several thousand queries per second, and the framework and JSON encoding become the limit instead. **Co-location is therefore the largest single lever** (Section 5.1), larger than any cache.

### 1.4 Query review and load baseline

- **Index review (#21, merged in PR #31).** All 18 service and guard queries were measured with `EXPLAIN (ANALYZE, BUFFERS)` at about 50 times today's data volume. Per-Projekt routes run below 1.1 ms. Four sort indexes were added. Two hot spots remain that indexes cannot fix: `GET /admin/uebersicht` sends every row of five tables, and `GET /admin/projekte` without pagination runs two count subqueries per Projekt (28.7 ms at review volume). Source: `docs/DATABASE.md` Section 9.
- **Load baseline (#19).**

  > **Placeholder: no k6 baseline is on `dev` yet.** Issue #19 (synthetic load seed and k6 scripts) is still open. When it merges, copy from `docs/PERFORMANCE.md`: machine, replicas (1), pool size (10), RPS reached, p50, p95, p99 and error rate per script, and check the estimate in Section 1.3 against it. Until then, every capacity number in this document is an estimate.

## 2. Scaling out and up

### 2.1 What is per-process today

| State | Where | With N replicas |
|---|---|---|
| Rate-limit counters | `Map` per policy inside `rateLimits()` (`apps/api/src/http/rate-limit.ts`) | **Breaks.** Each replica counts on its own, so the effective limit becomes up to N times the configured one, and a client spread across replicas by the load balancer is limited less than intended |
| Database pool | `new pg.Pool({ max: 10 })` (`apps/api/src/db/client.ts`) | **Multiplies.** N replicas hold up to N × 10 connections. Must stay under the Supabase limit (Section 2.3) |
| JWKS key cache | `createRemoteJWKSet` (`apps/api/src/auth/token.ts`) | Fine. A cache of public keys; each replica fetches its own copy |
| OpenAPI document | Built once at startup (`buildOpenApiDocument` in `apps/api/src/app.ts`) | Fine. Deterministic, same in every replica |
| Logger | Writes JSON to stdout (`apps/api/src/http/logger.ts`) | Fine. Lines carry `reqId`, so requests can be traced across replicas once logs are collected in one place |
| Sessions | None. Bearer tokens, CORS without credentials (`cors()` in `apps/api/src/http/middleware.ts`) | Fine. **No session affinity is needed**: any replica can serve any request |

So the API is stateless except for the rate limiter. That is the only thing that changes meaning with a second replica. Issue #35 replaced the limiter but kept it per-process on purpose; Section 6 describes what to add when there are several replicas.

### 2.2 Horizontal: replicas behind Caddy

**Trigger:** one API process is CPU-bound (CPU above about 70 % sustained under the k6 run) while the database is not the bottleneck, **or** availability needs a second process so a deploy or a crash does not take the API down. Not before the API is co-located with the database (Section 5.1): extra replicas do not shorten a network round trip.

Steps:

1. Run several `api` containers: `docker compose up -d --scale api=3`, or `deploy.replicas` in `docker-compose.yml`.
2. Let Caddy find all of them. Today the `Caddyfile` names one upstream. Caddy's `dynamic a` upstream resolves the Docker DNS name `api` to every container's address and refreshes it:

   ```caddyfile
   reverse_proxy {
   	dynamic a api 4000 {
   		refresh 10s
   	}
   	lb_policy least_conn
   	health_uri /health/ready
   	health_interval 5s
   	fail_duration 30s
   	lb_try_duration 2s
   }
   ```

   `least_conn` suits uneven request costs (the admin overview is far heavier than a single list). `round_robin` is fine too. `lb_try_duration` retries another upstream when one refuses the connection.
3. Point the active health check at readiness, not at `/health`. `/health` does not check the database today (`apps/api/src/app.ts`). `GET /health/ready` with a `select 1` comes with #32. Liveness (`/health/live`) must stay free of dependencies, or a database outage makes Docker restart every replica in a loop.
4. Recalculate the pool: N × `max` must fit the Supabase limit (Section 2.3).
5. Before step 1, decide the rate limit (Section 6.2).

### 2.3 Vertical: bigger box, bigger pool

| Knob | Today | When to change it |
|---|---|---|
| VPS size | Not bought yet (`docs/RUNBOOK.md` Section 2.2 is **[planned]**) | Start small (2 vCPU, 4 GB holds api, web, caddy and redis for today's data). Upgrade when host CPU stays above 70 % or memory above 80 % during the k6 run |
| Node heap | Node's default, which follows the container memory limit in Node 22 (`node:22-alpine` in `apps/api/Dockerfile`) | Set `NODE_OPTIONS=--max-old-space-size=<MB>` to about 75 % of the container memory limit once Compose sets a `mem_limit`, so the process fails with a heap error instead of being OOM-killed without a log line |
| pg pool `max` | 10 (`apps/api/src/db/client.ts`) | Raise only after co-location, and only if k6 shows requests waiting for a connection while Postgres CPU is low. Rule: replicas × `max` + migrate + headroom for the SQL Editor ≤ the connection limit of the Supabase compute size (read it in the Supabase console; it differs per plan) |
| Pooler mode | Not recorded for the deployed `DATABASE_URL` (`docs/THREAT-MODEL.md` O6). Migrations use the session pooler (`docs/DOCKER.md`) | Switch the API to Supavisor **transaction mode** (port 6543) when replicas × `max` approaches the direct-connection limit. Safe for this code base: no named prepared statements, no `SET`, no advisory locks or `LISTEN` in `apps/api/src` (checked with grep on 2026-11-20). Transactions (`db.transaction`, `.for("update")` in `services/kunde.ts`) work in transaction mode because they hold one server connection until commit. Migrations stay on the session pooler |

## 3. Load balancing options

| Option | Fits when | Health checks | TLS | Cost and limits |
|---|---|---|---|---|
| **Caddy on one VPS** (the `Caddyfile` today) | One machine, several `api` replicas on it | Active (`health_uri`) and passive (`fail_duration`) | Automatic (Let's Encrypt), already configured | No extra cost. One machine is still one point of failure: a host outage or reboot takes everything down |
| **Hetzner Load Balancer** in front of two or more VPS | Availability matters more than cost, or one VPS is full | HTTP checks per target | Can terminate TLS, or pass TCP through to Caddy on each VPS | Monthly fee per balancer (check the current price). Each VPS runs the same Compose stack. Rate limits and caches must then be shared across machines (Sections 6 and 7) |
| **Render autoscaling and Vercel** (issue #5) | Production stays on a platform instead of Hetzner | Render uses the service's health check path (`/health` today) | Platform-managed | Render autoscaling needs a paid workspace **[paid]**; the free tier sleeps (`docs/DECISIONS.md` 2026-11-18). Several Render instances raise the same per-process rate-limit problem. Vercel scales the web app on its own |

No option needs session affinity (Section 2.1).

Recommended order: Caddy on one VPS, then several replicas on that VPS, then a Hetzner Load Balancer once availability needs a second machine. Which platform runs production is still open in #5; this table is input to that decision, not the decision.

## 4. High traffic and incidents

### 4.1 Protections

| Protection | Today | Next step and trigger |
|---|---|---|
| **Backpressure at the pool** | None: a request waits for a free connection without limit (`apps/api/src/db/client.ts`) | Set `connectionTimeoutMillis` (about 2 s) on the pool and turn the error into `503` with `Retry-After`. Trigger: first k6 run that queues requests (#19), or any production incident with growing latency |
| **Query timeout** | None | `statement_timeout` (about 5 s) as a pool option, so one slow query cannot hold a connection forever. Same trigger |
| **HTTP timeouts** | Node's defaults; `server.ts` sets none | Set `server.requestTimeout` and `server.headersTimeout` explicitly, and Caddy's `transport http { read_timeout ... }` toward the API. Trigger: moving to Caddy on Hetzner (threat model 3.7 lists slow clients as open) |
| **429 and Retry-After** | `rateLimits()` answers `429 rate_limited` with `Retry-After` and `RateLimit-*` headers on every API route (`apps/api/src/http/rate-limit.ts`) | Built in #35 (Section 6) |
| **Graceful shutdown** | `server.close()` then `pool.end()`, no deadline (`apps/api/src/server.ts`). Docker sends `SIGKILL` 10 s after `SIGTERM` by default | Fail readiness first so Caddy stops sending traffic, wait one health interval, then close, with a hard deadline below Compose's `stop_grace_period`. Trigger: running two or more replicas, where rolling restarts should drop no requests |
| **Readiness** | Not built: `/health` is liveness only (`apps/api/src/app.ts`) | `/health/live` and `/health/ready` from #32 |
| **Circuit breaking toward the database** | None | After a run of consecutive connection errors, answer `503` immediately for a short cool-down instead of piling more requests onto the pool, and report not ready. Trigger: after #32 and the pool timeout exist, and only if an incident shows requests stacking up during a database outage. Small enough to write in-process; no library needed |

### 4.2 What to watch

| Signal | Where it comes from today | Alarm when |
|---|---|---|
| Latency per route | `durationMs` and `route` in the request log line (`requestLog` in `apps/api/src/http/middleware.ts`) | p95 of a read route above 200 ms for 5 minutes |
| Error rate | `status` in the same log line; Sentry once #32 lands | 5xx above 1 % of requests |
| Rate-limit hits | `status: 429` in the log | A sudden rise (attack, or a client bug that retries in a loop) |
| Database | Supabase console: connections, CPU, slow queries | Connections near the plan limit; CPU above 80 % |
| Pool queue | Not exposed. `pool.waitingCount` exists in `node-postgres` but is not logged | Add to readiness or a periodic log line once replicas exist |
| Host | `docker stats` on the VPS | CPU above 70 % or memory above 80 % sustained |

### 4.3 Runbook links

- Deploy and verify: `docs/RUNBOOK.md` Section 2.
- Roll back: `docs/RUNBOOK.md` Section 3.
- Database restore: `docs/RUNBOOK.md` Section 5.
- Open security items that matter under attack (O5 rate limit): `docs/THREAT-MODEL.md` Section 5.

First moves in a traffic incident: check the 429 count (is it abuse?), Supabase connections (is the pool exhausted?), and p95 per route (one route or all?). If one route is hot, the fastest relief is a tighter per-route limit, not more replicas.

## 5. Cheaper steps before Redis

Each of these is cheaper than running and securing a Redis instance, and each attacks a cost from Section 1.

### 5.1 Put the API next to the database

**Trigger:** before any production load, and before any other step in this section. The 34 ms round trip multiplies through every request (Section 1.3).

Supabase runs in eu-west-1, Ireland (`docs/RUNBOOK.md` Section 1). Hetzner has no data center in Ireland; its German locations (Falkenstein, Nuremberg) are typically 20 to 30 ms away from Ireland. Options: move the Supabase project to a Frankfurt region (eu-central-1) before go-live, or run the API in the same region as Supabase. Decide with #5. Measure after moving: `select 1` timed from the API host.

### 5.2 Fix the two heavy queries

**Trigger:** the k6 baseline (#19) shows `/admin/uebersicht` or `/admin/projekte` above budget, or the number of Projekte doubles from today.

From `docs/DATABASE.md` Section 9: page or scope `GET /admin/uebersicht` (it grows linearly with all data), and replace the per-Projekt count subqueries in `listAllProjekte` with one grouped join, or move the web client to the paginated form that #18 already offers.

### 5.3 In-process cache for the principal lookup

**Trigger:** after co-location, k6 shows `loadPrincipal` as a large share of request time, or the pool is saturated by it.

Cache `userId → { role, kundeId }` in a small LRU map per process, with a short TTL (30 to 60 s) and a size cap. It removes one of the three round trips from every request. The cost is staleness: a role change or an unlinked Kunde takes effect only after the TTL, per replica. This changes how `requireRole()` resolves the principal, so it needs P1a6's approval first (`AGENTS.md` Section 7).

### 5.4 HTTP caching headers

**Trigger:** bandwidth or JSON encoding time shows up in k6, not database time.

Today every response is `no-store` (`securityHeaders` in `apps/api/src/http/middleware.ts`), which is right for personal data. The safe improvement is an `ETag` plus `Cache-Control: private, no-cache` on GET lists: the browser revalidates and gets `304 Not Modified` with no body. This saves transfer and encoding, not database work, because the API still has to load the rows to compute the tag. Shared caches (Caddy, a CDN) must never store these responses, because they are per user.

### 5.5 Batch per-request queries

**Trigger:** after 5.1 to 5.3, the per-request round trips still dominate.

`loadPrincipal` and `projektAccess` could run as one query. This also touches auth code and needs approval.

## 6. Rate limiting strategy

### 6.1 Now: per-process limits in the API (issue #35)

#35 replaced `rateLimit()` with in-process token buckets (`apps/api/src/http/rate-limit.ts`): keyed by the verified user id when the request is authenticated and by client IP otherwise (the strict policy charges both), with bounded memory, policies from config, a general limit on the API, stricter limits on account linking and demo login, and `Retry-After` plus `RateLimit-*` headers. No new dependency and no Redis. Policies and defaults: `docs/API.md` Section 4.

This is correct for exactly one API process. The client IP comes from `X-Forwarded-For` only through `TRUST_PROXY` (`apps/api/src/config.ts`, `app.set("trust proxy", ...)` in `apps/api/src/app.ts`); it must equal the number of proxies in front of the API (1 behind Caddy, 1 on Render) or clients can choose their own IP.

### 6.2 With several replicas: a global limit at the edge

**Trigger:** the first time more than one API process serves traffic (Section 2.2, or Render autoscaling).

Keep the per-process limits from #35 as a per-replica safety net and add one global limit in front of all replicas:

- **Caddy:** the standard Caddy image has no rate limiter. The third-party `caddy-ratelimit` module needs a custom build with `xcaddy`, which means maintaining our own Caddy image. Limits by client IP only (Caddy cannot see the verified user).
- **Hetzner Load Balancer:** has no request-rate limiting; it only balances.
- **Divide the limit:** set each replica's limit to the global limit divided by N. Crude, but needs nothing new, and is acceptable for a small fixed N.

### 6.3 When a shared store becomes necessary

**Trigger:** one of these, measured or observed:

- Several replicas, **and** per-user limits must be exact across them (for example a strict limit on account linking, where N times the limit would weaken the enumeration protection in `routes/kunde.ts`).
- Replicas scale automatically, so "limit divided by N" cannot be configured in advance.

Then the counters move to Redis (Section 7), with the same keys as #35. If Redis is unreachable, the limiter falls back to the per-process counters rather than blocking every request or allowing unlimited traffic.

## 7. Redis: a future option

Not built now. This section is the plan for when a trigger fires, so the design is reviewed before the code.

### 7.1 Triggers

Add Redis when **at least one** is true:

1. The k6 run after Sections 5.1 to 5.3 still misses 300 RPS at p95 below 200 ms on read routes, and the time is spent in the database (Postgres CPU high, or the pool saturated).
2. More than one API replica runs and a shared rate limit is needed (Section 6.3).
3. The first background job is built and the BullMQ path is chosen (Section 8).

### 7.2 What to cache

| Key | Value | TTL | Invalidated by |
|---|---|---|---|
| `principal:{userId}` | `{ role, kundeId }` from `loadPrincipal` | 60 s | Account linking (`POST /konto/verknuepfen`), any profile change |
| `uebersicht:v{gen}` | The `/admin/uebersicht` bundle | 30 s | Any write in a service that changes Projekt, Kunde, Wohnung, Zähler or Stromvertrag: increment `uebersicht:gen` |
| `kunde:{kundeId}:projekte` | `GET /projekte` for that landlord | 5 min | Writes to that Kunde's Projekte |
| `projekt:{projektId}:{list}` | Per-Projekt lists (`wohnungen`, `zaehler`, `stromvertraege`) | 5 min | Writes in that Projekt (`services/wohnung.ts`, `zaehler.ts`, `stromvertrag.ts`) |

Not cached: single-row writes, the audit log (read rarely, must be exact), anything for an unauthenticated request.

### 7.3 Rules

- **Cache-aside.** Read the key; on a miss, query Postgres, write the key with its TTL, return. On every write, delete the affected keys (or bump the generation) **after** the transaction commits, never before.
- **Scope in every key.** Keys contain `kundeId`, `projektId` or `userId`, never the URL alone. Read the cache only after `requireRole()` and `projektAccess` have run, so a cached value can never cross a scope (`docs/THREAT-MODEL.md` 3.5).
- **Failure mode.** Redis down or slow means a cache miss, never an error: short client timeout (about 50 ms), log a warning, serve from Postgres. The API must pass its tests with Redis stopped.
- **TTLs as a safety net.** Invalidation can miss a path; the TTL bounds how stale a value can get. Short TTLs on authorization data (principal), longer on lists.
- **Security before first use.** No published port, a password, bound to the Compose network only (`docs/THREAT-MODEL.md` 3.5). Cached personal data falls under the same GDPR rules as the database.

### 7.4 Memory sizing

Today's data is about 1/50 of the review volume in `docs/DATABASE.md` Section 9: roughly 100 Projekte, 2,000 Wohnungen, 2,200 Zähler and 4,000 Stromverträge. At a few hundred bytes of JSON per row, the whole `/admin/uebersicht` bundle is a few MB, and principals are about 100 bytes each. `maxmemory 128mb` with `allkeys-lru` leaves room for 10 times today's data. Check with `INFO memory` after a k6 run instead of trusting this estimate.

### 7.5 Measuring the effect

Use the k6 scripts from #19 unchanged, against the same seeded database and the same replica count:

1. Baseline without cache (the #19 numbers).
2. Same run with the cache on. Report RPS, p50, p95, p99, error rate and the cache hit ratio (`keyspace_hits / (keyspace_hits + keyspace_misses)` from `INFO stats`).
3. One run with Redis stopped, to prove the failure mode: same results as the baseline, no errors.

Record all three in `docs/PERFORMANCE.md`.

## 8. Background jobs

`docs/ARCHITECTURE.md` Section 2 plans BullMQ for nightly aggregation, monthly statement PDFs and email notifications. None of these exist yet, and BullMQ needs Redis.

| Option | Needs | Good for | Limits |
|---|---|---|---|
| **BullMQ** (the locked choice, `AGENTS.md` Section 5) | Redis, a `worker` service in Compose | Retries, delays, concurrency limits, a dashboard | Brings in Redis even if nothing else needs it |
| **pg-boss** | Postgres only (it uses `SKIP LOCKED` queues in its own schema), one npm dependency | Same job patterns with no new infrastructure | Adds load and tables to Supabase; new dependency needs approval |
| **Cron on the VPS** | A Compose service or host cron that runs a Node script | Fixed schedules (nightly aggregation, monthly PDFs) | No retries or queue; a missed run must be noticed and re-run by hand |

**Trigger:** the first job that must run outside a request (first PDF statement, first email, or the first aggregation). At today's volume (about 100 Projekte, one PDF each per month), cron or pg-boss is enough. BullMQ becomes the natural choice once Redis exists for one of the triggers in Section 7.1. Choosing anything other than BullMQ deviates from the locked decision and needs a `docs/DECISIONS.md` entry first.

Whatever runs jobs must follow `docs/THREAT-MODEL.md` 3.6: re-read data by id, take recipients from the database, write audit rows, and use the same restricted database role as the API.
