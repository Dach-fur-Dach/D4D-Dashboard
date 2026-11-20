# Performance

Target (`docs/ARCHITECTURE.md` Section 2): 300 RPS on read-heavy dashboard routes at p95 below 200 ms, with the Redis cache, compared with a no-cache baseline. How to run the tests: `load/README.md`.

## 1. Baseline without cache (2026-11-20)

The first measurement, before any cache, index review or pagination. Later waves compare against it.

### Setup

| Item | Value |
|---|---|
| Machine | Apple M3 Pro, 11 cores, 18 GB RAM, macOS 27.2.1 |
| Docker | Docker Desktop VM with 11 CPUs and 7.7 GB |
| Database | `postgres:17` (17.11) in Docker on the same machine, default settings, port 54355 |
| API | 1 process, `npx tsx src/server.ts` on `dev` at `201a335` (pino logs of #17), Node 26.13.0, `NODE_ENV=development`, `LOG_LEVEL=warn` (no per-request log line) |
| Connection pool | `pg.Pool` with `max: 10` (`apps/api/src/db/client.ts`) |
| Cache | None |
| Load generator | `grafana/k6:1.3.0` in Docker on the same machine, reaching the API through `host.docker.internal` |
| Data | `npm run db:seed:load -w @d4d/api` on top of the demo seed: 503 Kunden, 504 Projekte, 10,006 Wohnungen, 11,508 Zähler, 10,006 Stromverträge, 10,000 Abrechnungen |
| Scenario | Ramping arrival rate: 30 s to 100 RPS, 30 s to 300 RPS, 60 s at 300 RPS. Thresholds p(95) < 200 ms, errors < 1 % |
| Logins | 50 kunde tokens (requests spread at random), 1 admin token at aal2 |

Load generator, API and database share one laptop, so the numbers are an upper bound for this code, not a prediction for the hosted setup (network round trips to Supabase alone were about 34 ms, see `docs/DECISIONS.md` 2026-11-18).

### Results

| Script | Route | Requests | Rate reached | p50 | p95 | p99 | Errors | Thresholds |
|---|---|---|---|---|---|---|---|---|
| `projekte.js` | `GET /api/projekte` | 25,650 | 300 RPS held for 60 s | 2.4 ms | 5.9 ms | 12.0 ms | 0 % | both pass |
| `projekt-detail.js` | all five routes together | 25,650 | 300 RPS held for 60 s | 2.5 ms | 5.9 ms | 13.4 ms | 0 % | all pass |
| | `GET /api/projekte/:id` | | | 2.2 ms | 5.2 ms | 10.8 ms | | |
| | `.../wohnungen` | | | 2.2 ms | 5.6 ms | 12.2 ms | | |
| | `.../zaehler` | | | 2.4 ms | 5.8 ms | 13.7 ms | | |
| | `.../stromvertraege` | | | 2.7 ms | 6.2 ms | 13.0 ms | | |
| | `.../abrechnungen` | | | 2.9 ms | 6.7 ms | 17.0 ms | | |
| `admin-uebersicht.js` | `GET /api/admin/uebersicht` | 3,237 started, 688 answered with 200 | about 5 RPS answered; 22,188 iterations dropped at the 600 VU cap | 33.9 s (successful requests) | 60 s (k6 timeout) | 60 s | 78.7 % | both fail |

The admin overview was also run with a lower peak on a freshly started API, to find what it sustains. The errors are `dial: i/o timeout`: while the process builds a response, it does not accept new connections in time.

| Peak | Requests | p50 | p95 | p99 | Errors | Thresholds |
|---|---|---|---|---|---|---|
| 5 RPS | 584 | 152 ms | 2.19 s | 2.64 s | 0.34 % | p95 fails, errors pass |
| 3 RPS | 404 | 176 ms | 1.10 s | 1.39 s | 3.46 % | both fail |

A first run on the branch before the rebase (request log through `console.log` to a file) gave the same picture: landlord routes p95 6.6 to 8.6 ms at 300 RPS, admin overview about 5 RPS answered and 71 % errors.

### Reading

- The landlord routes meet the target without a cache on this machine, with p95 about 25 times below the limit. The child lists are about 4 to 12 KB per response, because one building has 20 Wohnungen.
- `GET /api/admin/uebersicht` is the bottleneck. With 504 Projekte it returns about 11 MB of JSON in one response and needs about 165 ms of work per request in the single Node process (one request alone: 174 ms). The process therefore tops out near 6 requests per second, and anything above that queues until requests time out. A cache would hide the database part but not the JSON size; pagination or a smaller overview shape (issue #18) is the real fix, and the threshold for this route is not reachable as the route is today.
- Neither the 10-connection pool nor Postgres was the limit in these runs: the landlord routes stayed in single-digit milliseconds at 300 RPS.

### Not measured

- Hosted setup (Render, Supabase): never load-tested on purpose.
- More than one API process, a different pool size, `NODE_ENV=production`, and write routes.
- The per-request log at `LOG_LEVEL=info`, which is the default outside tests. Its cost is worth a run of its own.
- The index review (#31) merged into `dev` after `201a335` and is not in these numbers. It and the `/api/v1` pagination (#30) are the first changes to measure against this baseline.
