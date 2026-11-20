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
| API | 1 process, `npx tsx src/server.ts`, Node 26.13.0, `NODE_ENV=development`, request log to a file |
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
| `projekte.js` | `GET /api/projekte` | 25,649 | 300 RPS held for 60 s | 2.8 ms | 6.6 ms | 10.9 ms | 0 % | both pass |
| `projekt-detail.js` | all five routes together | 25,649 | 300 RPS held for 60 s | 3.2 ms | 7.4 ms | 11.3 ms | 0 % | all pass |
| | `GET /api/projekte/:id` | | | 2.8 ms | 6.6 ms | 10.5 ms | | |
| | `.../wohnungen` | | | 2.8 ms | 6.7 ms | 9.7 ms | | |
| | `.../zaehler` | | | 3.1 ms | 7.0 ms | 11.1 ms | | |
| | `.../stromvertraege` | | | 3.4 ms | 7.9 ms | 11.5 ms | | |
| | `.../abrechnungen` | | | 3.7 ms | 8.6 ms | 12.3 ms | | |
| `admin-uebersicht.js` | `GET /api/admin/uebersicht` | 2,458 started, 711 answered with 200 | about 5 RPS answered; 22,948 iterations dropped at the 600 VU cap | 14.6 s | 60 s (k6 timeout) | 60 s | 71.1 % | both fail |

The admin overview was also run with a lower peak, to find what it sustains:

| Peak | Requests | p50 | p95 | p99 | Errors | Thresholds |
|---|---|---|---|---|---|---|
| 5 RPS | 544 | 155 ms | 31.4 s | 32.2 s | 1.65 % | both fail |
| 3 RPS | 405 | 165 ms | 1.24 s | 2.17 s | 0.49 % | p95 fails, errors pass |

### Reading

- The landlord routes meet the target without a cache on this machine, with p95 about 25 times below the limit. The child lists are about 4 to 12 KB per response, because one building has 20 Wohnungen.
- `GET /api/admin/uebersicht` is the bottleneck. With 504 Projekte it returns about 11 MB of JSON in one response and needs about 165 ms of work per request in the single Node process (one request alone: 174 ms). The process therefore tops out near 6 requests per second, and anything above that queues until requests time out. A cache would hide the database part but not the JSON size; pagination or a smaller overview shape (issue #18) is the real fix, and the threshold for this route is not reachable as the route is today.
- Neither the 10-connection pool nor Postgres was the limit in these runs: the landlord routes stayed in single-digit milliseconds at 300 RPS.

### Not measured

- Hosted setup (Render, Supabase): never load-tested on purpose.
- More than one API process, a different pool size, `NODE_ENV=production`, and write routes.
- The request log was on (one `console.log` per request to a file). The structured logs of issue #17 may change the cost.
