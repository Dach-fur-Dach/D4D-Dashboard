# Dockerfiles and Docker Compose stack (api, web, redis, caddy)

- **Date / time:** 2026-11-20 12:42
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Backend roadmap Wave 1a, issue #8: multi-stage Dockerfiles for api and web, a root `docker-compose.yml` with api, web, redis and caddy (health checks, `depends_on: service_healthy`, env via `env_file`), `.dockerignore`, build scripts for the API, a CI step that builds the images, and a docs note. No worker yet. Render and Vercel must keep working unchanged.
- **Status:** Done (PR into `dev`)
- **Issues opened:** None

## 1. Summary
The portal now has a production-like Docker Compose stack for the Hetzner target. The API is compiled with `tsc` and runs with plain `node` as a non-root user; the web runs from Next.js standalone output, also non-root. Caddy terminates TLS and routes `/api/*` to the API and everything else to the web. All four services report healthy locally, and a new CI job builds both images on every PR.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/Dockerfile` | added | Stages: manifests, build, prod-deps, runtime. `HEALTHCHECK` on `/health` |
| `apps/api/tsconfig.build.json` | added | Emits CommonJS to `dist/`, excludes `src/db/import` (dev tool, uses `import.meta`) |
| `apps/api/package.json` | modified | New `build` and `start:prod` scripts; `start` and `dev` unchanged |
| `apps/web/Dockerfile` | added | Build with `NEXT_PUBLIC_*` build args, standalone runtime, `HEALTHCHECK` on `/` |
| `apps/web/next.config.ts` | modified | `output: "standalone"` and `outputFileTracingRoot` only when `NEXT_OUTPUT=standalone` |
| `docker-compose.yml` | added | api, web, redis, caddy; only caddy publishes ports |
| `Caddyfile` | added | `/api/health` rewritten to `/health`; `/api`, `/api/*` to api; rest to web |
| `.dockerignore` | added | node_modules, build output, env files, git, docs, CSV and import SQL |
| `.env.example` | added | Root template for the compose stack (api env plus web build values) |
| `.github/workflows/ci.yml` | modified | New `docker-build` job |
| `docs/DOCKER.md` | added | How to run the stack and why the API build emits CommonJS |

## 3. How it was implemented
The API source uses extensionless relative imports (`moduleResolution: Bundler`), which plain Node ESM cannot load after `tsc`. Instead of rewriting imports in 38 files (Wave 1d is editing `apps/api/src` in parallel), `tsconfig.build.json` compiles to CommonJS and the `build` script writes `dist/package.json` with `{"type":"commonjs"}`. `jose` is ESM-only and loads via `require(esm)`, which Node 22.12+ supports; the image uses `node:22-alpine` (22.23 at build time). Both Dockerfiles copy all workspace manifests so `npm ci -w <workspace>` matches the lockfile, and use `--ignore-scripts` because the root `prepare` script calls git. The API runtime gets production deps only from a separate stage. The web image bakes `NEXT_PUBLIC_*` at build time; compose passes `PUBLIC_URL` as the API URL, so the browser calls the API on the same origin through Caddy. Compose sets `NODE_ENV=production`, `PORT=4000` and `TRUST_PROXY=1` for the API, and reads the rest from `.env`.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| CommonJS build output | Add `.js` to all relative imports and emit ESM; bundle with esbuild | No source churn while 1d edits `src`; esbuild would be a new direct dependency |
| Standalone output gated by `NEXT_OUTPUT` | Always standalone | Guarantees the Vercel build is byte-for-byte the old config |
| Caddy rewrites `/api/health` to `/health` | Move the health route under `/api` | Render's health check uses `/health`; no API change needed |
| One root `.env` for compose | Separate env files per service | Compose interpolation and the api `env_file` share it; the `.gitignore` rule `!.env.example` already covers the template |
| Redis not a dependency of api | `api depends_on redis` | The API does not use Redis yet; caddy waits for all three |
| Image tags `redis:7.4-alpine`, `caddy:2.10-alpine` | `latest` | Pinned minor versions, reproducible builds |

## 5. Deviations from docs
None. `docs/ARCHITECTURE.md` lists a worker service; it is deferred to Wave 4 as the issue says.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (no queries)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed (`.env.example` holds placeholders and a local test secret only; `.env`, CSV and `import.sql` are in `.dockerignore`)
- [x] No schema change

## 7. How to test / verify
```bash
npm run typecheck                          # passes
TEST_DB_PORT=54340 npm test -w @d4d/api    # 31 pass
cp .env.example .env && docker compose up --build -d --wait
curl -k https://localhost/api/health       # {"ok":true}
curl -kI https://localhost/                # 307 to /login
docker compose exec api id -u              # 1000
docker compose exec web id -u              # 1000
docker compose down && rm .env
```
All of the above ran locally on Docker Desktop: all four services healthy, `/login` 200, a `_next/static` chunk 200, `/api/nope` 404 JSON from the API, `http://localhost/` 308 to https. `NEXT_PUBLIC_API_MODE=mock npm run build:web` still builds without a standalone folder. Image sizes: api 270 MB, web 350 MB.

## 8. Open questions and TODOs
- No `worker` service yet: the BullMQ worker entrypoint arrives in Wave 4 and adds its own compose service and Dockerfile target.
- Not checked against a real database or Supabase: the health check does not touch the database. A signed-in flow through the stack is unverified.
- The `security-reviewer` subagent was not run: no routes, queries or auth code changed.
- Wave 1d (#11) also edits `ci.yml` and `apps/api/package.json` and merges first; this branch needs a rebase then. PR #7 adds the `api-tests` job in `ci.yml` too.
- Running on Node 22 below 22.12 would break `require(esm)` for `jose`. 1d adds `engines` `>=22.5`; the image pins nothing below `22`, which currently resolves to 22.23.
- Image size not optimized (e.g. web 350 MB). Fine for now.
- The Caddy local CA certificate is not trusted by browsers; `-k` in curl. Real domains get Let's Encrypt.
- Out of scope, not touched: errors on the hosted dev deployment.

## 9. Review focus
1. `apps/api/tsconfig.build.json` and the `build` script: the CommonJS choice and `require(esm)` for `jose`.
2. `apps/web/next.config.ts`: the gate must leave the Vercel build unchanged.
3. `docker-compose.yml` and `.env.example`: env handling, nothing secret committed, `TRUST_PROXY=1` behind Caddy.
4. `.github/workflows/ci.yml` `docker-build` job.
