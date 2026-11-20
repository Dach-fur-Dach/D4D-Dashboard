# OpenAPI from Zod, /api/v1, cursor pagination, error catalogue

- **Date / time:** 2026-11-20 14:53
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 (side session of the backend roadmap coordinator, Wave 2f)
- **Task given:** Implement issue #18: OpenAPI 3.1 generated from the Zod schemas, served at `/api/openapi.json` with a docs page at `/api/docs`; the routers also under `/api/v1` with `/api` kept as an alias; cursor pagination on the audit log and the admin Projekt list; an error-code catalogue in `docs/API.md` with a test. P1a6 approved `@asteasolutions/zod-to-openapi` and the `package.json` change in the issue and in the coordinator's brief.
- **Status:** Done (PR into `dev`)
- **Issues opened:** None

## 1. Summary
The API router now answers under `/api/v1` and, unchanged, under `/api`. An OpenAPI 3.1 document is built at startup from the request schemas in `src/validation/` and served at `/openapi.json` with a Swagger UI page at `/docs` (both prefixes). `GET /admin/projekte` and `GET /admin/projekte/:projektId/audit` page with `limit` and an opaque keyset `cursor`; without either they return the same array as before, so the web client is not changed. `docs/API.md` Section 3 is now the full error catalogue, and a grep-based test fails when `src/` returns a code missing there.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/src/app.ts` | modified | Mounts the router at `/api/v1` and `/api`, adds the docs router |
| `apps/api/src/openapi/document.ts` | added | Route table, registry, `buildOpenApiDocument()` |
| `apps/api/src/openapi/schemas.ts` | added | Response schemas, page envelope |
| `apps/api/src/openapi/docs-page.ts` | added | Swagger UI HTML (cdnjs, SRI) and its CSP |
| `apps/api/src/routes/docs.ts` | added | `GET /openapi.json`, `GET /docs`, `allowPublic` |
| `apps/api/src/routes/admin.ts` | modified | Paginated branch on two routes |
| `apps/api/src/routes/demo.ts` | modified | `demoLoginInput` exported for the document |
| `apps/api/src/validation/pagination.ts` | added | `pageQuery`, cursor encode and decode |
| `apps/api/src/services/page.ts` | added | `sortKeyOf`, `olderThan`, `toPage` |
| `apps/api/src/services/audit.ts`, `services/projekt.ts` | modified | Keyset page queries, `id` as tie-breaker in the old order |
| `apps/api/test/versioned-api.test.ts` | added | 25 tests: prefix parity, pagination, tampered cursors, OpenAPI coverage, docs CSP, error catalogue |
| `apps/api/test/authz-matrix.test.ts` | modified | Runs every route under both prefixes, knows the `/api/v1` mount, two new public routes, tolerates HTML bodies |
| `apps/api/test/run.sh` | modified | `--test-concurrency=1` |
| `apps/api/package.json`, `package-lock.json` | modified | `@asteasolutions/zod-to-openapi` 7.3.4 (brings `openapi3-ts`, `yaml`) |
| `docs/API.md` | modified | Versioning and deprecation plan, pagination, public routes, error catalogue |
| `docs/DEPENDENCIES.md` | modified | New row, Swagger UI middleware in the "not added" list |
| `docs/DECISIONS.md`, `docs/ARCHITECTURE.md`, `docs/THREAT-MODEL.md` | modified | Decision entry, prefix line, new rows and O11 |
| `ai-docs/2026-11-20_1453_openapi-v1-pagination.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
`createApp` mounts one `express.Router()` twice, first at `/api/v1`, then at `/api`, so guards, rate limits and handlers are the same objects under both. `document.ts` holds a declarative route table (method, Express path, access, summary, body schema, response schema, paged flag) and registers each row with `OpenAPIRegistry`; paths get the `/api/v1` prefix, path params become uuid strings, non-public routes get the `bearerAuth` scheme, and every operation has a `default` error response. Demo routes are listed only when `DEMO_LOGINS` is on. The docs page loads Swagger UI 5.34.1 from cdnjs with sha512 SRI (checked against the files), and `/docs` alone sends a CSP that allows only that folder and the hash of the one inline script.

Pagination: `pageRequestOf(req.query)` returns null when neither `limit` nor `cursor` is present (old response), otherwise Zod parses `limit` (1 to 200, default 50) and decodes the cursor, a base64url JSON tuple of an ISO timestamp with microseconds and a uuid. The services select one row more than the limit, order by timestamp desc and id desc, and filter with a row comparison `(ts, id) < (cursor)`. The sort key is formatted by Postgres with `to_char`, because a JS `Date` would cut microseconds and skip or repeat rows. The admin Projekt pages are ordered by `created_at`, not by `updated_at` like the unpaginated list, because edits would move rows between pages.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Keep the array shape when no `limit`/`cursor` is sent | Always return `{ items, nextCursor }` and update `apps/web/src/lib/api/http.ts` | No web change, `dev` stays deployable without coordinating a web release |
| zod-to-openapi 7.3.4 | 8.x or 9.x | Those need zod 4; the repo uses zod 3.25 |
| Response rows as named passthrough objects with `id` | Full column schemas per table, or `drizzle-zod` | Full schemas by hand would drift from the Drizzle tables; `drizzle-zod` is another dependency |
| Static Swagger UI page from cdnjs | `swagger-ui-express` | No server dependency, as the issue preferred |
| Invalid cursor is `400 validation` | A new `invalid_cursor` code | Decoding is part of the Zod query schema, so the existing code and `issues` apply |
| `--test-concurrency=1` in `run.sh` | An isolated database per file, as the authz matrix does | The new test asserts complete page sets on the shared database, and `api.test.ts` asserts a Projekt count; sequential files are simpler. The suite still runs in about 5 seconds |
| Matrix runs every route under both prefixes | Check only that the two route sets match | The security review asked not to skip the `/api/v1` mount; doubling costs little |

## 5. Deviations from docs
`docs/ARCHITECTURE.md` said routers are mounted under `/api` and implied the API serves JSON only. It now names `/api/v1`, the alias and the docs page, with a `docs/DECISIONS.md` entry. Approved scope from issue #18.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (the two new routes are `allowPublic` on purpose; `scripts/check-routes.sh` passes)
- [x] `kunde` queries are scoped to the session user (both paginated routes are admin only; the audit cursor cannot leave the Projekt from `projektAccess`)
- [x] Inputs validated with Zod (`pageQuery`)
- [x] No secrets or real customer data committed (synthetic `.test` emails, the local test secret)
- [x] No schema change

## 7. How to test / verify
```bash
npm run typecheck                         # passes
npm run lint                              # passes
bash scripts/check-routes.sh              # passes
TEST_DB_PORT=54344 npm test -w @d4d/api   # 414 tests: 413 pass, 1 todo (bug #15)
```
Checked by hand: a throwaway server (no database needed for these routes) rendered `/api/v1/docs` in the browser pane with no console errors, so SRI and CSP let Swagger UI load; `/api/docs` and `/api/openapi.json` (OpenAPI 3.1.0, 22 paths without demo routes) answered as well. `npm run build:web` not run: `apps/web` is unchanged.

## 8. Open questions and TODOs
- O11 (decided with P1a6 in this session): `/openapi.json` and `/docs` stay public, also on the deployment with real data. The web bundle already exposes every route path and the document holds no data. Recorded in the decision entry and closed in the threat model.
- The web http client still calls `/api`. Moving it to `/api/v1` is step 2 of the deprecation plan in `docs/API.md` and a separate PR.
- Other lists (`/admin/kunden`, per-Projekt lists, `/admin/uebersicht`) are not paginated.
- Response schemas in the document only name the row type; columns are in `docs/DATABASE.md`.
- Security review folded in: authz matrix extended to `/api/v1` (M1), decision, architecture and threat-model updates (M2), CSP narrowed to the Swagger UI folder (L1), demo schema reused (L3). The review flagged the dependency approval as unrecorded (Section 7 FAIL); the approval is in issue #18 and the coordinator's brief and is recorded in this log.
- The read-gate hook again resolved paths against the main checkout (same finding as earlier logs).
- Existing, outside this change: `GET /projekte` (`summaryColumns`) and `GET /projekte/:id` return `vertragsstatus` to kunden (O4).

## 9. Review focus
1. `apps/api/src/app.ts`: the double mount, and that nothing path-specific breaks under `/api/v1` (logging uses `req.baseUrl`, which is now `/api/v1` or `/api`).
2. `services/page.ts` and `validation/pagination.ts`: keyset condition, microsecond sort key, cursor decoding.
3. `authz-matrix.test.ts` `mountPath()`: the probe path that tells the `/api` mount from `/api/v1`.
4. O11: the reasoning for keeping the OpenAPI document public on the real-data deployment.
