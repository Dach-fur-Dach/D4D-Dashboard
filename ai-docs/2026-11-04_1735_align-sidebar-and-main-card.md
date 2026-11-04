# Align sidebar and main card

- **Date / time:** 2026-11-04 17:35
- **Human:** Prahalad (P1a6)
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** The sidebar and main card should be on the same level.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
On long pages the page scrolled, so the sticky sidebar stayed inset while the main card slid up to the top edge. On desktop the shell is now exactly one viewport tall and the main card scrolls internally, so both cards always share the same top and bottom.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/components/shell.tsx` | modified | Desktop shell `lg:h-dvh`; sidebar no longer sticky; main `lg:overflow-y-auto` |

## 3. How it was implemented
Layout classes only. Below the `lg` breakpoint the layout is unchanged (page scroll).

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Main card scrolls internally | Keep page scroll and stretch the sidebar | Page scroll is what caused the offset |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
At 1440x900 on `/fragen-antworten` both cards measured top 20px, bottom 880px, document height equals viewport. Long admin pages were not scrolled in the browser.

## 8. Open questions and TODOs
- The Meine Daten sub-nav highlight uses a viewport IntersectionObserver and `scrollIntoView`; not re-tested inside the new scroll container.
- On very short windows the sidebar content is clipped, not scrollable.

## 9. Review focus
The Meine Daten sub-nav scroll behavior.
