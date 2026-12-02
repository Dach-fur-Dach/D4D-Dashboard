# Plan for a Claude connection (MCP) to the portal

- **Date / time:** 2026-11-26 10:19
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Recommend how internal staff can use Claude with the dashboard (MCP, CLI, plugin), then start building the plan for the MCP connection.
- **Status:** Done (plan written; three sign-in gaps left for a spike, by design)
- **Issues opened:** None

## 1. Summary
Wrote `docs/MCP.md`, a proposed plan for a remote MCP endpoint that lets D4D staff query portal data from claude.ai, Claude Desktop and Claude Code, shipped with a skill in an org plugin. The plan puts the endpoint inside the Express API at `/mcp` so tools reuse `services/` and `loadPrincipal()`, limits phase 1 to read-only tools for admins with aal2, and lists the decisions P1a6 must make before any code. Docs only, nothing built.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `docs/MCP.md` | added | Proposed plan, status Proposed |
| `ai-docs/2026-11-26_1019_mcp-connection-plan.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
Read the API auth path (`auth/token.ts`, `auth/principal.ts`, `http/guards.ts`), the route list, `services/uebersicht.ts`, the schema columns, `docker-compose.yml`, `Caddyfile`, `docs/API.md`, `THREAT-MODEL.md`, `ROADMAP.md`, `DEPENDENCIES.md`. Tools in the plan map to existing service functions; one new service (`searchProjekte()`) is proposed. A research subagent checked the MCP authorization spec, the TypeScript SDK and Supabase's OAuth server support on the web; its findings, with source links, are in `docs/MCP.md` Sections 5 and 11. Main findings: the current MCP spec is 2026-07-28 (stateless transport); SDK v2 needs zod 4 tool schemas while the repo is on zod 3; Supabase's OAuth server is in public beta and issues tokens with `aud: "authenticated"`, so an audience hook is needed to keep web and MCP tokens apart.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Propose MCP inside the API process | Separate `apps/mcp` calling `/api/v1` | One authorization path, no token passthrough (forbidden by the MCP spec), no new service. Left as decision D4 for P1a6 |
| Remote MCP plus plugin | CLI, plugin with skill only | CLI only works in Claude Code; a skill alone has no data access |
| Prefer Supabase as OAuth server | Own OAuth server; personal access tokens | Own issuer contradicts the 2026-11-09 decision; tokens skip TOTP |
| No tool uses `getAdminUebersicht()` | Reuse it for search | 11 MB per response on the load seed |
| Omit tenant names and addresses in phase 1 | Return full Stromvertrag rows | Data minimisation, real data on dev |

## 5. Deviations from docs
None yet. The plan itself would add a new surface to `docs/ARCHITECTURE.md` and is marked Proposed until P1a6 decides.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (no queries)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change (one is proposed for phase 2, D6)

## 7. How to test / verify
Read `docs/MCP.md` and check its statements against the cited files. `npm run typecheck` not run: no code changed.

## 8. Open questions and TODOs
- Not confirmed, left for the spike (build step 2): aal2 inside Supabase OAuth tokens (G2), setting `aud` per OAuth client with a Custom Access Token Hook (G1), Claude Code's loopback redirect against Supabase's exact redirect matching (G3), and whether zod 3.25's `zod/v4` subpath satisfies SDK v2.
- The facts come from a subagent's web research, partly from search snippets; the source links were not all re-opened by the main session.
- Decisions D1 to D7 for P1a6; a `needs-decision` issue is not opened yet.
- `GLOSSARY.md` does not exist; the plan says it would be written with the skill.

## 9. Review focus
1. Section 3: MCP inside the API process vs. a separate service.
2. Section 5: the sign-in options and the TOTP requirement.
3. Section 6: the tenant data rule and the tool list.
