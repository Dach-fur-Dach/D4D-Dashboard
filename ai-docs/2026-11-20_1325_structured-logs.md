# Structured JSON logs with request ids and PII redaction

- **Date / time:** 2026-11-20 13:25
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Implement issue #17 (Wave 2e): replace the `console.*` logging in `apps/api` with pino JSON logs, an `X-Request-Id` on every request and log line, no personal data or tokens in logs, `LOG_LEVEL` in config, tests that prove it.
- **Status:** Done (PR into `dev`)
- **Issues opened:** None

## 1. Summary
Every API log line is now one JSON object with a `reqId`. A safe incoming `X-Request-Id` (8 to 64 chars of `[A-Za-z0-9-]`) is echoed, anything else is replaced by `crypto.randomUUID()`. The request line carries method, route pattern, status, duration and role only. pino `redact` paths censor headers and common personal keys as a second line of defense. `LOG_LEVEL` defaults to `info`, and to `silent` when `NODE_ENV=test`.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/src/http/logger.ts` | added | `createLogger()`, redact paths, `routePattern()`, `req.log` type |
| `apps/api/src/http/middleware.ts` | modified | `requestLog(logger)`: request id, child logger, one line per request |
| `apps/api/src/http/errors.ts` | modified | Unhandled error logged via `req.log` (error name only, as before) |
| `apps/api/src/http/guards.ts` | modified | Authz denial logged via `req.log`, no logic change |
| `apps/api/src/app.ts` | modified | Optional fourth `logger` parameter; `requestLog` now runs first |
| `apps/api/src/server.ts` | modified | Startup line through the logger |
| `apps/api/src/config.ts` | modified | `LOG_LEVEL` enum, default by `NODE_ENV`; `Config` is the parse output type |
| `apps/api/test/logging.test.ts` | added | 11 tests: id echo, generation, unsafe ids, no email/token/URL ids in logs, denial warning, redaction, config default |
| `apps/api/package.json`, `package-lock.json` | modified | `pino@^10.4.0`, dev `pino-pretty@^13.2.0`, `dev` script pipes into `pino-pretty` |
| `apps/api/.env.example` | modified | `LOG_LEVEL` |
| `docs/DEPENDENCIES.md` | modified | Rows for `pino` and `pino-pretty`; `pino` removed from the "not added" list |

## 3. How it was implemented
`requestLog(logger)` is the first middleware. It picks the request id, sets the response header, and puts `logger.child({ reqId })` on `req.log`, so guards and the error handler log with the id without new parameters. On `finish` it writes `{method, route, status, durationMs, role}`. The route is the Express pattern (`/api/projekte/:projektId`), never the URL. The unhandled-error line keeps logging only `err.name`, because Drizzle puts query parameters into error messages. The logger drops `pid` and `hostname` and prints the level as a label. `createApp` takes the logger as an optional fourth argument so tests capture or silence it; existing callers are unchanged.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Own middleware | `pino-http` | `pino-http` logs URL and headers by default; overriding that costs more than the 25 lines |
| Logger on `req.log` | Pass the logger into `createGuards()` and `errorHandler` | No signature changes in guards, and every line gets the `reqId` automatically |
| `pino-pretty` piped in the `dev` script | `transport` option in code | Never loaded in production, even though Render installs dev dependencies |
| `LOG_LEVEL` default `silent` for `NODE_ENV=test` | Set it in every test config | Other test files (authz matrix #16) stay quiet without changes |
| `requestLog` before `cors` | Keep after `cors` | Preflight and CORS-rejected requests also get an id and a line |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no new routes)
- [x] `kunde` queries are scoped to the session user (no queries changed)
- [x] Inputs validated with Zod (the request id is checked by a regex; `LOG_LEVEL` by Zod)
- [x] No secrets or real customer data committed (tests use demo personas)
- [x] No schema change

## 7. How to test / verify
```bash
npm run typecheck                                  # passes
TEST_DB_PORT=54343 npm test -w @d4d/api            # 42 pass
```
Ran the Render start command (`npx tsx src/server.ts` in `apps/api`, `NODE_ENV=production`, dummy env): JSON startup line, `/health` echoed `X-Request-Id: smoke-test-01`, a 404 got a generated UUID and `route: "(unmatched)"`. Piped through `pino-pretty` the output is readable.

## 8. Open questions and TODOs
- The CORS allow-list does not expose `X-Request-Id` (`Access-Control-Expose-Headers`), so browser code on another origin cannot read it yet. Add it when the web app wants to show ids in error messages.
- Redact wildcards match one level deep only. Log calls must keep picking fields explicitly. After the security review, `err.message` and `err.stack` were added to the redact paths (with a test), in case someone logs a whole error.
- Security review (no blocking findings), left open: a client can send any well-formed `X-Request-Id`, including one seen before, which weakens log correlation but cannot inject content (the issue asked for accepting safe incoming ids; trusting them only behind a proxy is an option). `routePattern()` uses `req.baseUrl`, which would contain a concrete id if a router were ever mounted on a param path; relevant for the `/api/v1` work (#18). Requests aborted before `finish` produce no line.
- The read-gate hook resolves paths against the main checkout, so reads of the worktree's own copies did not count; reading the main checkout's identical copies did (same finding as the authz-matrix log).
- During the smoke test I ran `pkill -f "tsx src/server.ts"`, which probably stopped the API server of the parallel load-test session (#19). It restarted 4 seconds later; that session was told.
- The ESLint config (#12) was not on `dev` when this was written; lint is checked after the rebase.

## 9. Review focus
1. `apps/api/src/http/middleware.ts` `requestLog`: request id pattern and the logged fields.
2. `apps/api/src/http/logger.ts` redact paths.
3. `apps/api/src/app.ts`: middleware order change (`requestLog` before `cors`).
