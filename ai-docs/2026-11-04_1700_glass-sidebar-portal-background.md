# Glass sidebar and login background for the portal

- **Date / time:** 2026-11-04 17:00
- **Human:** Prahalad (P1a6)
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** Use the same background as the login page on the portal, make the sidebar translucent and strongly glassmorphic while keeping branding, make the main card much less translucent, and complete the sidebar design.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
The portal pages now use the same animated warm-to-sky gradient as the login page. The sidebar is a strong glass panel with brand color glows, and the main content card is a near-opaque white panel. The sidebar navigation, demo note, user card and logout were restyled to match.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/app/globals.css` | modified | Removed the `body:has([data-portal])` overrides; added `.glass-sidebar`, `.glass-sidebar-item`, `.glass-sidebar-note`, `.glass-panel` |
| `apps/web/src/components/shell.tsx` | modified | Sidebar and main use the new classes; brand divider under the logo, active item accent bar, gradient avatar |

## 3. How it was implemented
The off-white override that made portal pages differ from login was deleted, so the shared `.sky` backdrop shows through. `.glass-sidebar` layers yellow and blue radial glows over a faint white gradient with `blur(40px) saturate(200%)` and bright inner edges. `.glass-panel` is 90% white with a light blur, and inner cards inside it are 96% white.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| New dedicated glass classes | Reusing `.glass-strong` with overrides | Sidebar and panel need opposite opacity, so separate classes are clearer |
| Panel at 90% white | Fully opaque | Keeps a hint of the background and the shared glass language |

## 5. Deviations from docs
None. `docs/DESIGN.md` has no color or layout rules filled in yet.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (n/a)
- [x] Inputs validated with Zod (n/a)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
Run `npm run dev:web`, log in with a demo account from `apps/web/src/lib/mock/seed.ts`, open `/fragen-antworten` at 1440px width. `npx tsc --noEmit` in `apps/web` passes. Checked visually at 1440x900 only.

## 8. Open questions and TODOs
- Mobile and tablet top bar (`glass-strong`) was not restyled.
- The gradient animates on portal pages now; check that it is not distracting during long form work.
- Admin pages were not checked visually.

## 9. Review focus
1. Contrast of `text-ink-soft` nav labels on the sidebar glass while the gradient drifts.
2. Pages that use `glass-inner` outside the panel, which lost the portal-only override.
