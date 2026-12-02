# DESIGN.md filled from the web app, console checks recorded

- **Date / time:** 2026-11-26 13:05
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Fill `docs/DESIGN.md` with what is known. Record that P1a6 confirmed `TRUST_PROXY` on Render, admin TOTP and public sign-ups off. Vercel and the release to `main` are deferred to next week. Work on `backend/dev-testing`.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
`docs/DESIGN.md` was a skeleton. It now describes what `apps/web` already does: brand tokens, DM Sans, radius and glass surfaces, the shell layout and navigation, every page with its build status, components, states, tone and accessibility. Open points are listed instead of guessed. `docs/THREAT-MODEL.md` marks O1 (TOTP) and O2 (sign-ups off) done and `TRUST_PROXY=1` on Render confirmed, per P1a6.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `docs/DESIGN.md` | modified | Skeleton replaced by a draft from the code |
| `docs/THREAT-MODEL.md` | modified | O1, O2 and the `TRUST_PROXY` row |
| `ai-docs/2026-11-26_1305_design-doc-console-checks.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
Read `globals.css`, `layout.tsx`, `components/shell.tsx`, `components/ui/*`, `page-state.tsx`, the page list under `src/app`, `SECTION_LABEL` in `packages/shared` and `lib/content.ts`. Every value in DESIGN.md comes from those files.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Document the current design as the draft | Wait for design input | P1a6 asked to fill it with what is known; the code is the best source |
| List dropped features (chat, booking, invitations, sign-up page) as open | Remove them | Removing UI is a frontend task and a product decision |

## 5. Deviations from docs
None. DESIGN.md now records the existing app; it does not change it.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (no queries)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
Compare `docs/DESIGN.md` Section 4 with `apps/web/src/app/globals.css` and Section 6 with the routes under `apps/web/src/app`.

## 8. Open questions and TODOs
- DESIGN.md Section 11 lists the open design questions for Leo and Jasper.
- The console checks were confirmed by P1a6 in chat, not checked by the agent. O9 (demo profiles, stale deployments) stays open.
- Deferred by P1a6 to next week: Vercel plan or other web hosting (#5), release of `dev` to `main`.

## 9. Review focus
1. `docs/DESIGN.md` Section 6: page status column.
2. `docs/THREAT-MODEL.md` O1 and O2 wording.
