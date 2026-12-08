# Dependencies

Every runtime and dev dependency, why it is here, and what would replace it. Update this file in the same change that adds or removes a package. A package with no row here should not be in a `package.json`.

Rule: add a package only when the standard library or a few lines of our own code cannot do the job safely. Each addition needs human approval (`AGENTS.md` Section 7).

## apps/api

| Package | Kind | Why | Not used instead |
|---|---|---|---|
| `express` | runtime | HTTP routing, locked decision (`DECISIONS.md` 2026-11-09) | Hono, removed 2026-11-16 |
| `drizzle-orm` | runtime | Typed queries, locked decision | Hand-written SQL |
| `pg` | runtime | Postgres driver for Drizzle | `postgres.js` (Drizzle supports both, `pg` came first) |
| `jose` | runtime | Verifies Supabase JWTs (JWKS or HS256), signs local demo tokens. No dependencies of its own | `@supabase/supabase-js` (much larger, would only verify tokens), `jsonwebtoken` (no JWKS) |
| `zod` | runtime | Request validation, locked decision | |
| `@asteasolutions/zod-to-openapi` | runtime | Generates the OpenAPI 3.1 document from the same Zod schemas that validate requests (approved 2026-11-20, issue #18). Pinned to 7.3.4: the 7.x line supports zod 3 (8.x and later need zod 4); released 2025-06. Brings `openapi3-ts` | Writing the OpenAPI document by hand (drifts from validation), `zod-openapi` |
| `@d4d/shared` | runtime | Workspace package | |
| `pino` | runtime | Structured JSON logs with redaction (approved 2026-11-20, #17). `^10.4.0`, a release older than two weeks when added. `src/http/logger.ts`, request lines from `requestLog()` | `console.log` lines (not machine-readable, no request id), `pino-http` (logs URL and headers by default, would need more overrides than our 20-line middleware), `winston` (larger, no built-in redaction) |
| `@modelcontextprotocol/sdk` | runtime | MCP server and Streamable HTTP transport for the Claude connection (`src/mcp/`, approved by P1a6 on 2026-12-08, `docs/MCP.md` D2). Pinned to 1.32.2: the v1 line accepts zod 3, v2 needs zod 4. Brings its own dependencies (ajv, express, hono adapter and others), only loaded by `src/routes/mcp.ts` | v2 `@modelcontextprotocol/server` (needs zod 4), writing JSON-RPC handling by hand (protocol details, version negotiation) |
| `drizzle-kit` | dev | Generates and applies migrations | |
| `pino-pretty` | dev | Readable log output for `npm run dev` only, piped in the script, never imported. `^13.2.0`, older than two weeks when added | Reading raw JSON locally |
| `tsx` | dev | Runs TypeScript directly in dev, tests and seed | A build step with `tsc` |
| `typescript`, `@types/node`, `@types/pg`, `@types/express` | dev | Types | |
| `eslint`, `@eslint/js`, `typescript-eslint` | dev | `npm run lint`: recommended and type-aware rules for `src`, `no-explicit-any` as an error (approved 2026-11-20, #11). Versions older than two weeks when added: eslint 10.14.0, @eslint/js 10.0.1, typescript-eslint 8.72.1 | `tsc` alone (no unsafe-`any` or unused-variable checks), Biome (no type-aware rules) |

Deliberately not added, with what does the job instead:

| Would-be package | Replaced by |
|---|---|
| `cors` | `src/http/middleware.ts` `cors()`, 15 lines, one fixed origin |
| `helmet` | `securityHeaders` in the same file. The API serves JSON only |
| `morgan`, `pino-http` | `requestLog()`, logs the route pattern only so tokens in URLs never reach logs |
| `express-rate-limit` | `rateLimits()` in `apps/api/src/http/rate-limit.ts`: token buckets in memory, per process. A shared store or an edge limit when a second API process runs |
| `dotenv` | Node's `--env-file` flag |
| `supertest`, `jest`, `vitest` | `node:test` plus `fetch` against a real server |
| `swagger-ui-express`, `redoc-express` | `src/openapi/docs-page.ts`, a static page that loads Swagger UI 5.34.1 from cdnjs with subresource integrity |

Planned, not added yet (each needs approval when its feature is built): `ioredis` and `bullmq` for jobs, a mail client for invitations, a PDF library for statements.

## packages/shared

| Package | Kind | Why |
|---|---|---|
| `zod` | runtime | Shared schemas |
| `typescript` | dev | Types |

## apps/web

Only the package added with the Supabase sign-in is listed so far; the older web packages still need their rows.

| Package | Kind | Why | Not used instead |
|---|---|---|---|
| `@supabase/supabase-js` | runtime | Supabase sign-in in the browser: password, session refresh, TOTP enrollment and verification (approved 2026-11-18). Pinned to 2.118.0, a release older than two weeks when added | Calling Supabase Auth's REST API by hand: session refresh and MFA would be re-implemented |

## Checking

```bash
npm ls -w @d4d/api --depth=0   # compare against the table above
npm outdated -w @d4d/api
```
