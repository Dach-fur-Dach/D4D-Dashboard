# Billing year controls: one compact row

- **Date / time:** 2026-12-08 11:10
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Screenshot of the controls above the billing sheet (Status, Autarkie Standard %, Modell, Kosten, Saldo, Notiz, To-do, "Abrechnungen erstellen") with "minimize this to simpler options".
- **Status:** Done
- **Issues opened:** None

## 1. Summary
The controls above each billing year took four rows: labelled fields, three labelled figures, and two always-open text areas. They are now one row: the Status select, "Autarkie [ ] %", one line of text "Modell · Kosten · Saldo", a "Notiz und To-do" button and "Abrechnungen erstellen". Notiz and To-do open from the button, open by themselves when one of them has text, and the button shows how many are filled. The reason why billing cannot be created yet stays below the row.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/components/admin/abrechnung/jahr-panel.tsx` | modified | `Steuerleiste` layout, notes toggle |
| `ai-docs/2026-12-08_1110_abrechnung-steuerleiste-kompakt.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
Only the `Steuerleiste` markup changed. Saving still goes through the same `onUpdate` calls on change and on blur. `notizenOffen` starts true when Notiz or To-do has text; the component is keyed by those values, so after a save it remounts with the fields still open. The Status select and the Autarkie input carry `aria-label`s now that their visible labels are gone or shortened.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Fold Notiz and To-do behind a button | Merge them into one field; drop To-do | No API or data change; both fields keep their content |
| Modell, Kosten and Saldo as one text line | Keep three labelled figures | They are read only, the labels took a row of their own |
| Keep Autarkie visible for Mischpreis | Hide it when PV and Reststrom cost the same | It still sets the PV / Netz split shown in the sheet |

## 5. Deviations from docs
None.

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
Browser (done, mock mode on `web-mock-3001`, 1440 px): admin, Abrechnung, Bernd Beispiel, 2026. The controls take one row plus the hint, the notes are closed. "Notiz und To-do" opens both fields; typing a note and leaving the field saves it ("Notiz gespeichert"); after reopening the year the button reads "Notiz und To-do (1)" and the fields are open.

## 8. Open questions and TODOs
- In the narrow card next to the sidebar the two buttons wrap to a second line. Acceptable, not changed.
- The Notiz and To-do text areas have no accessible name in the tree (unchanged from before).

## 9. Review focus
1. `jahr-panel.tsx` `Steuerleiste`: that every control still saves as before.
