# Page no longer scrolls past the app shell

- **Date / time:** 2026-12-07 10:37
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Screenshot of the admin Projekt page scrolled past the shell into empty background: the whole page can scroll, it should not.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
From `lg` the shell is one screen high and only `main` scrolls. Absolutely positioned elements inside `main` (the `sr-only` table captions and labels) had no positioned ancestor, so they were placed against the page and stretched the document to about 5200 px on a 768 px window. `main` is now `relative`, so they stay inside its scroll area. The document is now exactly one screen high.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/components/shell.tsx` | modified | `relative` on `main` |
| `ai-docs/2026-12-07_1037_shell-no-page-scroll.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
One class. Found by listing absolute elements in `main` whose `offsetParent` was `body`.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Make `main` the containing block | `overflow: hidden` on `body`, or `relative` on each table | Fixes every page and keeps the real cause from hiding behind a clipped body |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes changed)
- [x] `kunde` queries are scoped to the session user (no queries changed)
- [x] Inputs validated with Zod (no inputs changed)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
Mock mode, admin, `/admin/projekte/p-1` at 1024 x 768: `document.documentElement.scrollHeight` is 768 (was 5210), `main` scrolls on its own.

## 8. Open questions and TODOs
- Only checked on the admin Projekt page; other pages share the shell and should benefit the same way.

## 9. Review focus
1. `shell.tsx`: `relative` on `main` changes the containing block for any absolute child in the content area.
