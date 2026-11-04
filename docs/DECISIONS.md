# Decisions Log

ADR-style log of decisions that affect architecture, scope, or design and weren't already locked in `ARCHITECTURE.md` / `DESIGN.md`. Newest on top. Append only, never edit or delete a past entry; if a decision changes, add a new entry that supersedes it and link back.

Every entry here should trace back to a GitHub issue labeled `needs-decision` where the discussion happened.

## Template

```
## <short title>
- **Date:** YYYY-MM-DD
- **Status:** Proposed / Decided / Superseded by #<entry>
- **Issue:** #<github issue number>
- **Context:** why this came up
- **Decision:** what was decided
- **Consequences:** what this rules out or requires elsewhere
```

---

## Agent workflow enforced by hooks, git hooks and CI
- **Date:** 2026-11-04
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The process rules (read order, ownership lanes, stop-and-ask, session log, commit format) lived only as prose and depended on each agent complying. Team members use different tools (Claude Code, Lovable, Cursor). The Portal docs were also moved into this monorepo (`apps/web`, `apps/api`, `packages/shared`), so `frontend/` paths in older entries below map to `apps/web/`.
- **Decision:** `AGENTS.md` (imported by `CLAUDE.md`) is the single rule file. Claude Code hooks in `.claude/` block edits and commit/push/PR until the required docs were read, deny backend-lane edits for any git user other than `P1a6`, force a prompt on protected paths, and block ending a session without a log entry. `.githooks/commit-msg` and `.github/workflows/process.yml` enforce commit format, em dashes, the session log, the AI trailer and `requireRole()` on every API route. `CODEOWNERS` requires `@P1a6` review on backend-lane paths. Supabase Auth was considered and rejected again: the locked decision stays Better Auth.
- **Consequences:** Hooks need `jq`. Hook gates only bind Claude Code; CI binds every tool but only if branch protection requires the `process` check and code-owner review (a GitHub setting). The read gate checks that a file was opened with the Read tool, not that it was read in full. Bash-based file writes bypass the edit gate, so human review stays the last line of defense.

## Handover reference material removed entirely
- **Date:** 2026-09-28
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** The two entries below kept `frontend/_reference/HANDOVER.md`, `assets/`, and `screenshots/` around as the living design/behavior spec after the Vite `source/` was removed. Once the Next.js port (see below) was verified working, the spec's job was done: its content is now embodied in the actual `frontend/src/` code, and the folder was just repo clutter.
- **Decision:** Deleted `frontend/_reference/` entirely (`HANDOVER.md`, `NOTE.md`, `README.md`, `assets/`, `screenshots/`). Removed the now-dangling references to it in `AI_PREREADING.md`. The full original content is still recoverable from git history at commit `4abbd0f` if a future question ("why does this page say exactly this?") needs the original spec text.
- **Consequences:** No reference doc exists anymore for the exact German copy, formulas, and FAQ answers baked into the frontend; that information now lives only as strings inside `frontend/src/`. If it's ever needed in prose form again, check out `4abbd0f:frontend/_reference/HANDOVER.md` from git history rather than trying to reverse-engineer it from the components.

## Next.js frontend scaffolded, reference source removed
- **Date:** 2026-09-28
- **Status:** Decided
- **Issue:** None (decided directly with the human)
- **Context:** Following the decision below to keep Next.js App Router, the actual frontend needed to exist rather than just be planned. Rebuilding every page from `HANDOVER.md` prose from scratch would risk drifting from the exact copy, formulas, and behavior the handover specifies, so instead each reference component was ported mechanically: `react-router-dom` calls swapped for `next/navigation`/`next/link` equivalents, page components moved into `app/**/page.tsx`, shared `isVermieterView` state lifted from React Router's `App.tsx` into a React Context (`useVermieterView`) since Next.js App Router pages don't share a common parent component the way nested routes did. The framework-agnostic shadcn/ui components, hooks, and business logic (`ContractsStep.tsx`, `InstallationStep.tsx`, the onboarding state machine) were copied over unchanged.
- **Decision:** `frontend/` now contains a working, building, linting Next.js App Router app under `frontend/src/`, matching all 12 routes plus the root redirect and 404 page from `HANDOVER.md` Section 3. `frontend/_reference/source/` (the Vite implementation) was deleted since its content is now superseded by the real app and its presence inside `frontend/` broke `next build`'s typecheck (it tried to compile the Vite project too). `frontend/_reference/HANDOVER.md`, `assets/`, and `screenshots/` were kept as the living design/behavior spec.
- **Consequences:** Future frontend work happens in `frontend/src/`, not `frontend/_reference/`. One known cosmetic gap: the two Recharts area charts (`/dashboard`, `/reststrom`) render blank in this session's browser-automation environment (a `ResponsiveContainer` text-measurement quirk specific to that environment, reproduced even after pinning the exact recharts version the reference used); everything else, including all forms, the onboarding flow, and the Vermieter/Mieter view switch, was verified working in-browser. Re-check the charts in a real browser before treating that as a real bug.

## Lovable/Vite handover kept as reference only, frontend stays Next.js
- **Date:** 2026-09-28
- **Status:** Decided
- **Issue:** None (decided directly with the human; no async discussion needed)
- **Context:** Received a full dev handover (`HANDOVER.md`, screenshots, brand assets, and source) for a client-only demo built in Vite + React Router + TypeScript via Lovable. It defines the exact target look, copy, and behavior for the portal, but its stack conflicts with the locked frontend decision in `ARCHITECTURE.md` (Next.js App Router).
- **Decision:** Keep the Next.js App Router decision. The handover is stored at `frontend/_reference/` as design and behavior reference only (not built, not deployed, no dependency install). The real frontend is built from scratch in `frontend/` as a Next.js App Router app, matching the reference's routes, copy, design tokens, and component behavior, but wired to the real backend instead of `localStorage`.
- **Consequences:** Nobody should `npm install` or run `frontend/_reference/source/` as-is. Porting each page/component from the reference into the Next.js app is a real task, not a copy-paste; `HANDOVER.md` Section 20 ("Known limitations and fidelity traps") lists demo-only behavior that should not be carried over uncritically into production (no auth, static mock data, no real uploads, etc.) (see `AI_PREREADING.md` for how those production gaps should be handled).
