# Load tests (k6)

k6 scripts for the read-heavy API routes. Target: 300 RPS at p95 below 200 ms (`docs/ARCHITECTURE.md` Section 2). Results and the baseline live in `docs/PERFORMANCE.md`.

Local only. Never run these against Render, Vercel or Supabase: `run.sh` refuses any `BASE_URL` that is not local, and the load seed refuses any database that is not on localhost.

| Script | Route(s) | Signed in as |
|---|---|---|
| `projekte.js` | `GET /api/projekte` | a random load-test kunde |
| `projekt-detail.js` | `GET /api/projekte/:id`, `/wohnungen`, `/zaehler`, `/stromvertraege`, `/abrechnungen` (one random route per request) | a random load-test kunde, on their own Projekt |
| `admin-uebersicht.js` | `GET /api/admin/uebersicht` | the load-test admin (aal2) |

Scenario (`lib/common.js`): ramping arrival rate, 30 s up to a third of the peak, 30 s up to the peak, 60 s at the peak. Thresholds: `http_req_duration` p(95) < 200 ms and `http_req_failed` < 1 %. k6 runs in Docker (`grafana/k6:1.3.0`), there is no npm dependency.

## Run

Needs Docker. Run from the repo root. The ports avoid the defaults so a load run does not clash with `db:local` (54329), the tests (54339) or `npm run dev` (4000).

1. Local database with migrations and the demo seed, in its own container on port 54355:

   ```bash
   LOCAL_DB_NAME=d4d-load-db LOCAL_DB_PORT=54355 npm run db:local -w @d4d/api
   ```

2. Load seed: 500 Kunden with one Projekt each, 10,000 Wohnungen, 11,500 Zähler, 10,000 Stromverträge, 10,000 Abrechnungen, 50 kunde logins and 1 admin. Takes a few seconds. Writes signed tokens (valid 8 hours) and Projekt ids to `load/out/tokens.json`, which is gitignored (`LOAD_TOKENS_FILE` changes the path, relative to `apps/api`). `LOAD_KUNDE_LOGINS` changes the number of kunde logins.

   ```bash
   NODE_ENV=development DATABASE_URL=postgres://postgres:postgres@localhost:54355/postgres SUPABASE_JWT_SECRET=local-load-test-secret-0123456789abcdef npm run db:seed:load -w @d4d/api
   ```

   It refuses a non-local `DATABASE_URL` (also a `?host=` in its query string), `NODE_ENV=production`, a token path outside `load/out/`, and a database that already has load data. A local SSH tunnel to a hosted database would still look local: never point it at one. To start over, repeat step 1.

3. API against that database, in a second terminal. Use the same `SUPABASE_JWT_SECRET` as in step 2, otherwise every request gets 401. `LOG_LEVEL=warn` turns the per-request log line off, so logging does not distort the numbers. `RATE_LIMIT_API_MAX` is raised because the default (300 per minute per user, `docs/API.md` Section 4) would answer 429 to the load-test logins.

   ```bash
   cd apps/api && NODE_ENV=development PORT=4055 DATABASE_URL=postgres://postgres:postgres@localhost:54355/postgres LOG_LEVEL=warn RATE_LIMIT_API_MAX=1000000 SUPABASE_JWT_SECRET=local-load-test-secret-0123456789abcdef npx tsx src/server.ts
   ```

4. One script at a time, about 2 minutes each:

   ```bash
   load/run.sh projekte
   ```

   ```bash
   load/run.sh projekt-detail
   ```

   ```bash
   load/run.sh admin-uebersicht
   ```

   `PEAK_RPS=50 load/run.sh projekte` changes the peak, `MAX_VUS` the VU cap (default 600). On Linux without Docker Desktop, set `BASE_URL=http://localhost:4055` and add `--network host` in `run.sh`.

5. Clean up: stop the API (Ctrl+C), then `docker rm -f d4d-load-db`.

## Results

k6 prints the thresholds and per-route timings at the end. The full summary of each run is written to `load/out/<script>-summary.json` (gitignored). Copy the numbers that matter into `docs/PERFORMANCE.md`, with the machine and setup.
