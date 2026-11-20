# API rate limits: token buckets per user or IP, three policies

- **Date / time:** 2026-11-20 15:15
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 (side session of the backend roadmap coordinator)
- **Task given:** Implement issue #35: replace the in-memory fixed-window limiter with a small in-process limiter (no new dependency, no Redis), keyed by verified user id or client IP, with bounded memory, policies from config applied by path, `429 rate_limited` with `Retry-After` and `RateLimit-*` headers, docs and tests. Do not edit `src/services/*` or `src/routes/*`.
- **Status:** Done (PR into `dev`)
- **Issues opened:** None

## 1. Summary
Every request on the API router (`/api/v1` and `/api`) now passes one token-bucket limiter before authentication. A client is the verified user id when the bearer token is valid, else `req.ip`. Three policies come from config: strict for account linking and the demo login, a higher one for the OpenAPI document and docs page, and a general one for everything else; `/health` is not limited. Refusals answer `429 {"error":"rate_limited"}` with `Retry-After`, and every limited response carries `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/src/http/rate-limit.ts` | added | `createTokenBuckets()`, `policyFor()`, `rateLimits()` |
| `apps/api/src/http/middleware.ts` | modified | Old fixed window removed, `rateLimit()` is a no-op shim; CORS exposes the rate-limit headers |
| `apps/api/src/app.ts` | modified | `api.use(rateLimits(config, verifyToken))` before the routers |
| `apps/api/src/config.ts` | modified | Six `RATE_LIMIT_*` variables, `TRUST_PROXY` comment |
| `apps/api/.env.example` | modified | Same variables, `TRUST_PROXY` hop-count warning |
| `apps/api/test/rate-limit.test.ts` | added | Bucket unit tests with a fake clock, policy table, HTTP tests |
| `docs/API.md` | modified | Section 4 policy table, `rate_limited` in the catalogue (replaces `too_many_requests`) |
| `load/README.md` | modified | API start command raises `RATE_LIMIT_API_MAX` (added after rebasing onto the k6 PR #38) |
| `docs/SCALING.md` | modified | Current state and Section 6.1 now describe the built limiter (added after rebasing onto #39) |
| `docs/THREAT-MODEL.md`, `docs/DEPENDENCIES.md` | modified | Stale `rateLimit()` references, O5 narrowed |
| `ai-docs/2026-11-20_1515_api-rate-limits.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
`createTokenBuckets({ max, windowMs, maxKeys })` keeps a `Map` of `{ tokens, at }`. A take refills lazily (`max` per window), takes one token if there is one, and re-inserts the key so Map order is least recently used first; beyond `maxKeys` the first key is dropped. `sweep()` deletes buckets that are full again (they behave like missing ones) and runs on an unref'd interval. `rateLimits()` builds one bucket set per policy, picks the policy with `policyFor(method, path)` (lowercased, trailing slashes stripped, because Express routes case-insensitively and non-strictly) and keys the client with `verifyToken` on the bearer token, falling back to `ip:<req.ip>`. It is mounted once on the shared router, so both prefixes share the buckets.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Token bucket | Sliding window counter or log | Exact `Remaining` and `Retry-After`, two numbers per key |
| Verify the token in the limiter | Key on the unverified `sub`; limit after the route guards | Unverified claims could be forged to drain someone's bucket; route files are off limits, so the limiter must run before the guards |
| At the key cap: drop refilled buckets, else a shared overflow bucket | LRU eviction (first version); refuse new keys | LRU let a client reset its own drained bucket by spraying fresh IPs (review M1); refusing would lock out real clients |
| Strict policy charges user and IP | User only | Several accounts behind one IP would multiply the strict limit (review M2) |
| IPv6 keyed by /64 | Full address | One host usually holds a whole /64 (review M1) |
| No-op `rateLimit()` shim in `middleware.ts` | Edit `routes/kunde.ts` and `routes/demo.ts`; keep the old limiter | Routes are changed by a parallel PR; keeping the old limiter would double-limit and answer a second code |
| Defaults: api 300/min, docs 600/min, strict 30 per 15 min, 10,000 keys | Lower general limit | The web app fires several calls per page; strict matches the old account-linking limit |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no new routes)
- [x] `kunde` queries are scoped to the session user (no queries)
- [x] Inputs validated with Zod (config values)
- [x] No secrets or real customer data committed (local test secret, demo personas, documentation IP ranges)
- [x] No schema change

## 7. How to test / verify
```bash
npm run lint -w @d4d/api                     # passes
npm run typecheck                            # passes
TEST_DB_PORT=54349 npm test -w @d4d/api      # 448 tests: 447 pass, 1 todo (bug #15)
```

## 8. Open questions and TODOs
- Follow-up: remove the two `rateLimit(...)` calls in `routes/kunde.ts` and `routes/demo.ts` and then the shim in `middleware.ts`, once the parallel routes PR has merged.
- Load tests (#19) would get 429 at the default 300 per minute per user; `load/README.md` now starts the API with `RATE_LIMIT_API_MAX=1000000`. Not re-run with k6 here.
- Limits are per process. A global limit at the edge or in a shared store is documented by the scaling docs session (#34).
- The read-gate hook again resolved paths against the main checkout.

## 10. Security review result
The `security-reviewer` subagent found no bypass of the strict policy (it tried case, trailing slashes, percent-encoding, `//`, `/./`, `;`, both mounts), no keying on unverified data and no leaks. Fixed after the review, each with a test:
- **M1:** the key cap evicted the least recently used bucket, so a client could reset its own drained bucket with about 10,000 fresh IPs (cheap with IPv6). Now only refilled buckets are dropped (sweep at the cap, at most once per second); otherwise new clients share one overflow bucket. IPv6 is keyed by its /64.
- **M2:** with user-id keys, one IP with many accounts got many times the strict limit. The strict policy now charges both the user and the IP bucket.
- **M3:** an unmatched `/api/v1` path fell through to the `/api` alias and was charged and token-checked twice. A `res.locals` flag now charges once.
- **L3:** the no-op shim is marked `@deprecated`.

Left open:
- **L1:** the token is verified here and again in the route guard, also for already refused clients. jose caches the JWKS (no network amplification); the cost is one signature check. Reusing the claims needs a change in `guards.ts` (auth, Section 7).
- **L2:** a wrong `TRUST_PROXY` fails silently (0 behind a proxy puts everyone in one bucket). No startup guard was added; P1a6 should confirm that Render's hop count is 1.
- **L4:** sweep timers are never cleared (unref'd, matters only in tests); HEAD on the docs routes uses the api policy.

## 9. Review focus
1. `apps/api/src/http/rate-limit.ts` `policyFor()`: that no spelling of the strict routes reaches the general policy.
2. `clientKey()`: keying on verified claims only, and the extra token verification per request.
3. `TRUST_PROXY` on Render (1) and later behind Caddy.
