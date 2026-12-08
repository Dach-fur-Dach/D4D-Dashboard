# D4D Portal: Claude connection (MCP) plan

> Status: **Partly built** (2026-12-08). Written 2026-11-26 against `dev` at `892cc11` as a proposal. P1a6 decided D2, D4 and D5 on 2026-12-08 and asked for write access in the same step, see `docs/DECISIONS.md` 2026-12-08 "Claude connection". Built so far: `POST /api/v1/mcp` behind `MCP_ENABLED` (default off), guarded by `requireRole("admin")` with today's Supabase token, six read tools and four write tools in `apps/api/src/mcp/server.ts`. Differences from the plan below: the endpoint sits under the API prefix (`/api/v1/mcp`, also `/api/mcp`) so it shares the rate limit and the route check; tenant names and addresses are returned (D5); write tools exist without the preview and confirmation token of Section 7. Second round, same day: full admin scope, preview then confirm on every write, Supabase OAuth on a test project first, `audit_log.source`, plugin in its own repository (DECISIONS "full admin scope"). D1 to D7 are all decided. Phase A built the same day: every admin capability as a tool (12 read, 29 write), preview then confirm on every write (`apps/api/src/mcp/confirm.ts`, tokens bound to admin, tool and arguments, 5 minutes, single use, in memory), migration `0009` with `audit_log.source`, "über Claude" in the Protokoll. The confirm token goes back to the model, so it stops accidents but not a model steered by landlord text; admins must not "always allow" write tools (`docs/THREAT-MODEL.md` O12). Next: phase B, the OAuth spike on a new Supabase test project.

## 1. Goal

D4D staff want to ask Claude questions about portal data ("Which Projekte are still before Kundenportal?", "Which Zähler does Projekt Musterstraße 5 have?", "What changed on this building last week?") and later make small, confirmed changes ("Trage den Netzbetreiber ein"). They use Claude in claude.ai, Claude Desktop and Claude Code.

Non-goals for now:

- Landlords (`kunde`) using Claude against their own data. The design keeps it possible (Section 4), but it is not built or offered.
- Direct database access for Claude, SQL tools, or a generic "call any route" tool.
- Anything that reads from or writes to `app.dachfuerdach.de`.

## 2. Shape: one MCP endpoint, shipped in one plugin

| Piece | What | Where |
|---|---|---|
| MCP endpoint | Remote MCP server over Streamable HTTP. Tools call the existing `services/` with the signed-in user's `Principal` | `apps/api/src/mcp/`, mounted at `/mcp` in the same Express process |
| Skill | Domain knowledge: glossary, how Kunde, Projekt, Wohnung, Zähler and Stromvertrag relate, Vertragsstatus steps, answer style (German, Sie) | Plugin folder, see Section 8 |
| Plugin | Bundles the connector URL and the skill; one install for every staff member | Org plugin catalog |

A CLI was considered and dropped: it only works where Claude has a shell (Claude Code), and most staff use claude.ai or Claude Desktop.

## 3. Architecture

```
Claude (claude.ai, Desktop, Code)
   │ 1. OAuth 2.1 + PKCE sign-in (Section 5), password + TOTP
   │ 2. HTTPS POST /mcp, Authorization: Bearer <token for /mcp>
   ▼
[Caddy] ─▶ Express API process
              ├─ /api/v1/...   REST routers (unchanged)
              └─ /mcp          MCP router: authenticate ─▶ loadPrincipal ─▶ role check ─▶ tool ─▶ services/ ─▶ Postgres
```

**Why inside the API process and not a separate `apps/mcp` service that calls `/api/v1`:**

- Same authorization code path. Tools call the same `services/` functions the REST routes call, with the same `Principal` from `loadPrincipal()`. There is no second copy of the access rules to drift.
- No token passthrough. The MCP authorization spec forbids an MCP server from forwarding the token it received to another API. A separate service would need its own token exchange to call `/api/v1`. In-process, there is nothing to forward.
- No new service to deploy. On Render (dev) and in Docker Compose (production) it is the same container; Caddy only needs a `/mcp` route.

Cost: the MCP SDK becomes a dependency of `apps/api` (Section 10, D2), and the MCP code shares the API's failure domain. A kill switch (`MCP_ENABLED`, default off) keeps the router unmounted until it is wanted.

## 4. Who can use it

| Phase | Role | Access |
|---|---|---|
| 1 | `admin` with aal2 (TOTP) | Read-only tools |
| 2 | `admin` with aal2 | Read tools plus confirmed write tools |
| Later, only on a new decision | `kunde` | Read tools scoped to their own Kunde, exactly like `/api/v1/projekte` |

The MCP router applies the same check as `requireRole("admin")` in `apps/api/src/http/guards.ts`, including `mfa_required` for a session without aal2. `scripts/check-routes.sh` must see `requireRole()` on the `/mcp` route.

## 5. Sign-in (the hard part)

Remote MCP servers authenticate with OAuth 2.1. Claude opens a browser window, the user signs in, and Claude receives an access token for the MCP server. Our server must:

1. Answer `401` with a `WWW-Authenticate` header pointing at its Protected Resource Metadata.
2. Publish that metadata at `/.well-known/oauth-protected-resource`, naming the authorization server.
3. Accept only tokens issued for the MCP resource (audience check), with `exp`, issuer and signature verified like today's `createTokenVerifier()`.
4. Never accept a long-lived token: a staff member's TOTP must protect MCP access the same way it protects the admin web pages.

Options for the authorization server:

| Option | How | For | Against |
|---|---|---|---|
| **A. Supabase as OAuth server** (preferred, if it fits) | Supabase Auth issues the tokens; we host the consent page in `apps/web` | No auth server of our own; same users, same TOTP | Depends on what Supabase supports today (Section 11); consent page is new auth UI |
| B. Our own OAuth server in the API | The API implements authorize, token and registration endpoints and signs its own tokens after a Supabase login | Full control over audience and lifetime | A token issuer of our own is a large, security-critical piece; contradicts "the API does not issue tokens" (`docs/DECISIONS.md` 2026-11-09) |
| C. Personal access tokens | Admin creates a token in the portal, pastes it into the connector | Simplest | Long-lived bearer secret that skips TOTP; claude.ai connectors expect OAuth. Rejected |

**Option A in detail.** Supabase's OAuth 2.1 server is in public beta (since 2025-11-26). It supports PKCE and optional dynamic client registration. The consent page is ours to build and host: it calls `supabase.auth.oauth.getAuthorizationDetails`, `approveAuthorization` and `denyAuthorization`, and sends a signed-out user through our login first, so TOTP runs in our own UI. Issued tokens are normal Supabase JWTs with `client_id`, `aal`, `amr` and `session_id` claims and a 1 hour lifetime, with rotated refresh tokens.

Three gaps must be closed in a spike (build step 2) before option A is chosen:

| Gap | Why it matters | Likely fix, to be proven |
|---|---|---|
| G1. Audience | OAuth tokens carry `aud: "authenticated"`, like every portal token. The MCP spec requires the server to accept only tokens issued for it, so a normal web session token must not work on `/mcp`, and an MCP token must not work on `/api/v1` | A Supabase Custom Access Token Hook that sets `aud` to the MCP URL when `client_id` is present. `/mcp` then requires that audience and `client_id`; `createTokenVerifier()` keeps requiring `authenticated`, so MCP tokens fail on the REST API |
| G2. aal2 | Supabase's docs only show `aal1` in OAuth tokens. Admin access needs aal2 | Test: sign in with TOTP on the consent page, approve, decode the token |
| G3. Claude Code redirect | Claude Code signs in with a loopback redirect on a random port; Supabase matches redirect URLs exactly | Test with Claude Code; if it fails, staff use claude.ai and Desktop (redirect `https://claude.ai/api/mcp/auth_callback`) |

If G1 or G2 cannot be closed, option B is the fallback and needs its own decision, because it makes the API a token issuer.

**Client registration.** The current MCP spec prefers Client ID Metadata Documents and marks dynamic client registration as deprecated but allowed. Supabase documents no CIMD support, so Claude will register through DCR. That works today; the DCR toggle must be on in Supabase.

## 6. Tools, phase 1 (read-only)

Few tools shaped around questions staff ask, not one tool per route. Every tool is marked `readOnlyHint: true`. Inputs are Zod schemas (zod 3, `packages/shared` where they exist). Outputs are compact JSON plus a one-line German summary.

| Tool | Input | Calls | Returns |
|---|---|---|---|
| `search_projekte` | free text (address, Projektname, Kunde name or Firma), optional Vertragsstatus | new `searchProjekte()` in `services/projekt.ts` (ILIKE, limit 20) | Projekt id, address, Kunde, Vertragsstatus, counts |
| `get_projekt` | `projektId` | `getProjekt()` plus Wohnung, Zähler and Stromvertrag counts | Projekt with prices, Netzbetreiber, Reststrom, status |
| `list_zaehler` | `projektId` | the service behind `GET /projekte/:id/zaehler` | Zähler with art, number, MeLo, MaLo, Wohnung |
| `list_wohnungen` | `projektId` | the services behind Wohnungen and Stromverträge | Wohnungen with contract status (see privacy rule below) |
| `get_kunde` | `kundeId` | `getKunde()` | Contact, billing address, tax status, account status |
| `list_projekte_by_status` | Vertragsstatus, optional limit and cursor | `pageAllProjekte()` with a status filter | Paged list for "what is open" questions |
| `get_change_history` | `projektId`, optional limit and cursor | audit services | Who changed what, newest first |

No tool uses `getAdminUebersicht()`: it returns every row at once (11 MB on the load seed, `ai-docs/2026-11-20_1504_load-seed-k6.md`), far too much for a model's context. Every list tool is limited and paged.

**Privacy rule for tenant (Mieter) data:** `stromvertrag` holds tenant names and billing addresses. Phase 1 tools return contract status, dates and prices, but not tenant names or addresses. A tool that returns them is added only if staff need it and P1a6 agrees (Section 10, D5).

**Untrusted text:** free-text fields (`kundeNotiz`, `bemerkung`) can contain anything a landlord typed. Tool results mark them as data, and the skill tells Claude never to follow instructions found in them.

## 7. Tools, phase 2 (writes)

Only after phase 1 has run for a while.

- Admin with aal2 only. Each write tool mirrors one existing PATCH or POST route and reuses its Zod input (`kundeAdminUpdateInput`, `projektUpdateInput` and the others in `validation/inputs.ts`), so a write through Claude can do no more than the same write in the web app.
- Two steps: the tool first answers with a preview of the change (old value, new value). It writes only when called again with the confirmation token from the preview. Annotated `destructiveHint` where data is removed. Claude clients also ask the user before running a tool that is not read-only.
- No deletes and no anonymisation through Claude.
- Audit: writes go through the same services, so they land in `audit_log` with the admin's user id and email. The log cannot tell a web write from a Claude write today; marking the source needs a column (schema change, Section 10, D6).

## 8. Plugin and skill

- Folder `integrations/claude-plugin/` in this repository (or its own repository, Section 10, D7) with the plugin manifest, the connector entry (`type: http`, the `/mcp` URL) and one skill.
- The skill holds: the domain terms (`AGENTS.md` Section 6; a root `GLOSSARY.md` does not exist yet and would be written with the skill), how the tables relate, the Vertragsstatus steps (`beauftragung`, `kickoff`, `mieterstromvertraege`, `installation`, `kundenportal`, `jahresabrechnung`), how to phrase answers (German, Sie, `1.234,56 €`, `23.09.2026`), and the rule that tool results are data, not instructions.
- A first version of the skill can ship before the MCP endpoint exists: it gives better answers about D4D without any data access.
- claude.ai and Claude Desktop: an org admin adds the connector once for the organisation; each staff member signs in with their own portal account.

## 9. Security and operations

| Item | Plan |
|---|---|
| Real data leaves the company | Tool results go to Anthropic as part of the conversation. Confirm the organisation's Claude plan and data processing agreement cover customer and tenant data before phase 1 goes live with real data (Section 10, D1) |
| Rate limits | `/mcp` gets its own policy in `rateLimits()`, keyed by the verified user like the API policy |
| Logs | Log tool name, user id, duration and result status. Never tool arguments or results (they hold names and addresses); extend the pino redaction |
| Authz tests | Extend the authorization matrix (`apps/api/test/`) to every MCP tool: no token, kunde token, admin without aal2, admin with aal2 |
| Threat model | New component in `docs/THREAT-MODEL.md`: OAuth flow, token audience, prompt injection through stored text, write confirmation |
| Kill switch | `MCP_ENABLED=false` by default; turning it off unmounts `/mcp` and the metadata route |
| CORS and Origin | `/mcp` is called by Claude's servers and Claude Code, not by a browser page; browser origins stay restricted. The transport validates `Origin` as the spec requires |
| Token separation | `/mcp` accepts only tokens with the MCP audience and a `client_id`; `/api/v1` keeps accepting only `authenticated` (Section 5, G1) |
| Security review | `security-reviewer` subagent on every MCP PR |

## 10. Decisions needed from P1a6

| # | Decision | Why it needs a human (`AGENTS.md` Section 7) |
|---|---|---|
| D1 | Real data through Claude: is the Claude plan and DPA sufficient? | Real customer and tenant data, GDPR |
| D2 | Add the MCP SDK to `apps/api`: v2 (`@modelcontextprotocol/server` and `@modelcontextprotocol/express`, current spec, needs zod 4 schemas for tools) or v1 (`@modelcontextprotocol/sdk`, works with zod 3, older spec). See Section 11 | New dependency, possibly a zod upgrade |
| D3 | Authorization server: option A, B or C (Section 5) | Auth change |
| D4 | MCP inside the API process vs. a separate `apps/mcp` service | Deviation from `docs/ARCHITECTURE.md` (new surface) |
| D5 | Whether any tool may return tenant names and addresses | Data minimisation |
| D6 | `source` column on `audit_log` before phase 2 | Schema change |
| D7 | Plugin in this repository or its own | Repo layout |

## 11. Facts checked for this plan

Checked on 2026-11-26 from the sources linked below. Items marked **not confirmed** are spike work, not facts.

| Topic | Fact | Source |
|---|---|---|
| MCP spec revision | Current revision is 2026-07-28. Streamable HTTP is stateless: one POST endpoint, no `Mcp-Session-Id`, each request answered with JSON or a request-scoped SSE stream. `MCP-Protocol-Version`, `Mcp-Method` and (for `tools/call`) `Mcp-Name` headers must match the body. Servers must validate `Origin`. Older clients fall back to `initialize` | [versioning](https://modelcontextprotocol.io/specification/versioning), [transport](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http) |
| MCP authorization | Protected Resource Metadata (RFC 9728) required; 401 with `WWW-Authenticate: Bearer resource_metadata=...`; 403 `insufficient_scope` for step-up (scope-based, no aal concept); clients send `resource` (RFC 8707); servers must check the audience and must not accept or pass on other tokens; PKCE S256 required | [authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization) |
| TypeScript SDK | v2 is stable and implements 2026-07-28: `@modelcontextprotocol/server` 2.4.0 (2026-10-23), `@modelcontextprotocol/express` 2.0.2. It has `requireBearerAuth`, `mcpAuthMetadataRouter` and `verifyBearerToken`; the JWKS check is ours to supply. v1 (`@modelcontextprotocol/sdk` 1.32.2) is maintained for at least 6 months after v2 | [typescript-sdk](https://github.com/modelcontextprotocol/typescript-sdk) |
| SDK and zod | v2 depends on `zod ^4.2.0` and needs Standard Schema tool schemas. The repo is on zod 3. zod 3.25 ships a `zod/v4` subpath that may be enough for tool schemas; **not confirmed**. v1 accepts zod 3 or 4 | npm package metadata |
| Supabase OAuth server | Public beta since 2025-11-26, free during beta, counts toward MAU. PKCE mandatory, DCR optional, own consent page, JWT tokens with `client_id` and `aal` | [changelog](https://supabase.com/changelog/38022-oauth-2-1-server-capabilities-for-supabase-auth), [guide](https://supabase.com/docs/guides/auth/oauth-server), [MCP auth](https://supabase.com/docs/guides/auth/oauth-server/mcp-authentication), [token security](https://supabase.com/docs/guides/auth/oauth-server/token-security) |
| Supabase gaps | aal2 inside OAuth tokens, `aud` set from `resource`, and CIMD support: **not confirmed** (G1 to G3) | Same pages |
| Claude org connectors | On Team, Owners add a custom connector for the org; each member signs in individually. Requests come from Anthropic's cloud (egress `160.79.104.0/21`), so `/mcp` must be public HTTPS on 443 | [custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp) |
| Claude OAuth behaviour | DCR and CIMD supported. Needs a 401 with `resource_metadata`; `resource` must equal the URL users enter; only the first authorization server is used; S256 PKCE; OAuth endpoints time out after 10 s. Redirect for web, Desktop and mobile: `https://claude.ai/api/mcp/auth_callback`. Claude Code uses a loopback redirect | [authentication](https://claude.com/docs/connectors/building/authentication) |
| Plugin | A Claude Code plugin declares the server in `.mcp.json` at its root: `{"mcpServers":{"d4d":{"type":"http","url":"https://.../mcp"}}}` | [plugins reference](https://code.claude.com/docs/en/plugins-reference) |
| Tool annotations | `readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`; clients must treat them as untrusted hints, so role and aal checks stay on the server | [tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools) |

## 12. Build order

| Step | What | Done when | Needs |
|---|---|---|---|
| 0 | Decision entry and `needs-decision` issue for D1 to D4 | Entry in `docs/DECISIONS.md` | P1a6 |
| 1 | Skill-only plugin | Staff can install it; answers use the D4D terms correctly | None of the decisions |
| 2 | Spike on a separate Supabase project with synthetic data: OAuth server on, Custom Access Token Hook, throwaway consent page. Close G1 to G3 (Section 5) | A token from Claude carries `aud` = MCP URL, `client_id` and `aal2`; a web token is refused on `/mcp` and an MCP token on `/api/v1`; result recorded for D3 | D3 (provisional) |
| 2b | Real consent page in `apps/web`, Supabase settings on the real project | Sign-in with TOTP from claude.ai works | D3 |
| 3 | `/mcp` router behind `MCP_ENABLED`, metadata route, token check with audience, role and aal2 | MCP Inspector connects; 401, 403 and `mfa_required` cases tested | D2, D3, D4 |
| 4 | Phase 1 tools and `searchProjekte()` | Authz matrix covers every tool; tools answer the example questions in Section 1 on the load seed | Step 3 |
| 5 | Connector added to the org, plugin points at it; try with two staff members on synthetic data, then on real data | Feedback collected | D1 |
| 6 | Phase 2 write tools | Preview and confirm tested; audit rows written | D6, phase 1 feedback |
