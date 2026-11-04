# Sidebar matches the main card

- **Date / time:** 2026-11-04 17:20
- **Human:** Prahalad (P1a6)
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** The glassy blue sidebar looked bad; make it match the main card.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
Corrects [glass-sidebar-portal-background](2026-11-04_1700_glass-sidebar-portal-background.md). The sidebar no longer uses heavy glass with color glows. It now has the same 90% white panel treatment as the main card. Brand touches stay small: logo divider, blue accent bar on the active item, light blue active tile, cream demo note, gradient avatar.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/app/globals.css` | modified | `.glass-sidebar` now equals `.glass-panel`; item and note tiles use solid brand tints |
| `apps/web/src/components/shell.tsx` | modified | Hover and sub-nav states use `bg-black/5` instead of white overlays |

## 3. How it was implemented
CSS values only. Class names from the earlier entry are kept.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Same opacity as main card | Lighter glass with less saturation | User asked for a match |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
`npm run dev:web`, log in with a demo account, open `/fragen-antworten` at 1440px. `npx tsc --noEmit` passes.

## 8. Open questions and TODOs
Mobile top bar still uses `glass-strong`.

## 9. Review focus
Whether the sidebar should still show any visible glass effect.
