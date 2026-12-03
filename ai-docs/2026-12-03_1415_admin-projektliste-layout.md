# Admin project list: clearer layout, no red

- **Date / time:** 2026-12-03 14:15
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** "have the arrangement and organisation of the projekte overview more organised and structured better and dont use red anywhere in this screen" (screenshot of `/admin` with real data).
- **Status:** Done
- **Issues opened:** None

## 1. Summary
The admin project list was hard to scan: most cell text was right-aligned on desktop, badges wrapped, rows had different heights and open items were red. The right alignment came from the shared table cell, so every flat table had it on desktop. The list now has five aligned columns (Objekt, Vermieter, Status, Onboarding, Zuletzt geändert), one-line cells with truncation, and no red: missing or open data uses the neutral `muted` badge.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/components/ui/data-table.tsx` | modified | The phone-layout wrapper's `text-right` leaked into desktop cells through `display: contents`; desktop cells now inherit the cell's own alignment |
| `apps/web/src/components/status-badge.tsx` | modified | "Nicht gesetzt" and "x offen" use `muted` instead of `danger`; `BereitschaftBadge` gets a `labelled` variant ("Abrechnung: 4 offen", "Abrechnungsbereit") |
| `apps/web/src/app/(portal)/admin/(console)/projekt-liste.tsx` | modified | New column layout, address split into street and place, onboarding cell on fixed lines, search above the status filter |
| `docs/DESIGN.md` | modified | `--danger` is for errors only; admin list structure |
| `ai-docs/2026-12-03_1415_admin-projektliste-layout.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
- `TCell` renders its children inside a `<span class="text-right md:contents">`. `display: contents` removes the box but not inheritance, so on desktop every cell's text was right-aligned. Adding `md:[text-align:inherit]` lets the `td` decide again. This also fixes the other flat tables (Wohneinheiten, Abschläge, admin sections), which were affected the same way.
- The list uses `table-fixed` with fixed widths for Status (232 px) and Onboarding (176 px, 200 px from `2xl`); Objekt and Vermieter share the rest and truncate. Vertragsstatus, Konto and Abrechnung stack in one Status column, which saves a column and makes the table fit 1280 px. "Zuletzt geändert" shows from `2xl` (1536 px). Below the minimum width the table scrolls inside its card instead of squeezing names.
- After a first look P1a6 asked for a simple check instead of the Konto badge: `EingeladenHaken` shows a green check after the landlord's name once invited ("Eingeladen" or "Konto aktiv" as its accessible label and tooltip), nothing before. The Status column keeps the Vertragsstatus and the Abrechnung badge. `KontoBadge` stays on the project detail page.
- `splitObjekt()` shows the Objekt label as street plus "PLZ Ort" on two lines.
- Checked in mock mode in the browser pane at 1280, 1600, 1920 px and 375 px: no sideways page scroll, no console errors, no red.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Neutral `muted` badge for open items | Amber `warning` | P1a6 asked for no red; an unfinished project is the normal state, so a calm neutral reads better than a warning on most rows |
| One Status column with three badges | Separate Abrechnung column | Five columns fit 1280 px; six needed horizontal scrolling |
| Fix alignment in `TCell` | Override per table | Root cause, fixes every table |

## 5. Deviations from docs
`docs/DESIGN.md` said `--danger` marks "Status nicht gesetzt". Changed by P1a6's instruction and updated in the doc.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes changed)
- [x] `kunde` queries are scoped to the session user (no queries changed)
- [x] Inputs validated with Zod (no inputs changed)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
```bash
npm run typecheck
```
Start the web app in mock mode, sign in as `admin@d4d.test`, open `/admin` at 1280 and 1920 px: all text left-aligned, three badges in Status, no red. Then open a landlord's `/wohneinheiten` and check its table is left-aligned too.

## 8. Open questions and TODOs
- Not checked with the 80 real projects; very long names truncate with an ellipsis (full text on the detail page).
- Other screens still use `danger` for real errors, as intended.

## 9. Review focus
1. `data-table.tsx`: the alignment change affects every flat table; tables that pass `align="right"` should still right-align on desktop.
2. `projekt-liste.tsx` at 1280 px with real data.
