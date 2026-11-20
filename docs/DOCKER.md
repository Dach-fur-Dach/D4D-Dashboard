# Docker Compose stack

The production-like stack for the Hetzner VPS (`AGENTS.md` Section 5): `api`, `web`, `redis` and `caddy` in `docker-compose.yml`. Postgres is Supabase and has no container. The dev deployment on Render and Vercel does not use any of this (`docs/DECISIONS.md` 2026-11-18).

## Services

| Service | Image | Notes |
|---|---|---|
| `migrate` | `apps/api/Dockerfile`, target `migrate` | One-shot: `npx drizzle-kit migrate`, then exits. `api` waits for it to succeed. Reads `DATABASE_URL` (owner role) from `.env.migrate` only, see below |
| `api` | `apps/api/Dockerfile` | Compiled with `tsc` (`npm run build -w @d4d/api`), runs `node dist/server.js` as user `node`. Health check `GET /health` |
| `web` | `apps/web/Dockerfile` | Next.js standalone output, runs as user `node`. `NEXT_PUBLIC_*` values are build args, so changing them needs a rebuild |
| `redis` | `redis:7.4-alpine` | Cache only, default settings, no volume. Nothing uses it yet |
| `caddy` | `caddy:2.10-alpine` | TLS and reverse proxy (`Caddyfile`): `/api/*` to `api`, `/api/health` to the API's `/health`, everything else to `web`. Only service with published ports (80, 443) |

`caddy` starts once the other three report healthy. There is no `worker` service yet; the BullMQ worker adds its own service and Dockerfile target when it exists.

## Migrations

`migrate` applies pending migrations from `apps/api/drizzle/` before `api` starts. It uses the owner connection string, which the API itself must never hold (`docs/RUNBOOK.md` Section 2.1), so it lives in a second file that only `migrate` reads. In production that is the owner role over the Supabase session pooler (port 5432), never the transaction pooler. Before the first run against Supabase, do the journal check in `docs/DATABASE.md` Section 10, Step 1.

```bash
printf 'DATABASE_URL=%s\n' 'postgres://postgres:postgres@host.docker.internal:54329/postgres' > .env.migrate   # local; mode 600 on a server
docker compose run --rm migrate     # apply migrations on their own, without starting the stack
```

Without `.env.migrate`, `migrate` exits with an error and `api` does not start: the stack refuses to run against a database it could not migrate.

Every `docker compose up` applies pending migrations as the owner role, so review each new `apps/api/drizzle/*.sql` in its PR before deploying it to the VPS. The exited `migrate` container keeps its environment, so `docker inspect` shows the owner string: anyone in the `docker` group can read it, the same as the mode-600 `.env.migrate`. Remove the container after a deploy with `docker compose rm -f migrate` if that matters. The `migrate` image is the full build stage (source, dev dependencies): build it locally, never push it to a registry or use it as a runtime image. On Linux, `host.docker.internal` in a local `.env.migrate` needs `extra_hosts: ["host.docker.internal:host-gateway"]`.

## Run it locally

```bash
cp .env.example .env        # then edit; never commit .env
# and .env.migrate, see Migrations above
docker compose up --build -d --wait
curl -k https://localhost/api/health    # {"ok":true}
curl -kI https://localhost/              # 307 to /login
docker compose down
```

`localhost` gets a certificate from Caddy's local CA, hence `-k`. For a real host set `SITE_ADDRESS` to the domain and `PUBLIC_URL` and `WEB_ORIGIN` to `https://<domain>`; Caddy then requests a Let's Encrypt certificate, which needs ports 80 and 443 reachable from the internet.

The example `.env` points the API at a local test secret and a database on the Docker host (`npm run db:local -w @d4d/api`). In production set `SUPABASE_JWKS_URL` instead of `SUPABASE_JWT_SECRET`, the real `SUPABASE_JWT_ISSUER` and the Supabase `DATABASE_URL`. The API refuses to start with a missing or contradictory config.

## Why the API build emits CommonJS

The API source uses extensionless relative imports (`moduleResolution: Bundler`), which `tsx` accepts and Node's ESM loader does not. `apps/api/tsconfig.build.json` therefore compiles to CommonJS and the build script marks `dist/` with `{"type":"commonjs"}`. `jose` is ESM-only and loads through `require(esm)`, available from Node 22.12. Switching to ESM output later means adding `.js` to every relative import.

## CI

The `docker-build` job in `.github/workflows/ci.yml` runs `docker compose build` with `.env.example`, so both images stay buildable. It does not start the stack.
