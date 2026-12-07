# Admin Zähler and Stromverträge tables fit their card

- **Date / time:** 2026-12-07 11:00
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** Screenshots of the admin Projekt page: the Zähler and Stromverträge tables run past the right edge of their card and the opened edit form is cut off. Fix the UI and merge to dev.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
The admin Projekt page puts the sections in a column next to a side panel, so the card is much narrower than the viewport. The tables and the opened forms picked their columns from the viewport width, so they were wider than the card (866 px and 1010 px in a 648 px card in mock mode). Tables and forms now react to the width of their own container, and the table sits in a horizontal scroll wrapper as a last resort.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/components/ui/data-table.tsx` | modified | `Table` wraps the table in an `@container` div with `overflow-x-auto` |
| `apps/web/src/components/admin/zaehler-section.tsx` | modified | Alt-Zählernummer, Bauart and Art columns hide in narrow cards; form grids use container breakpoints |
| `apps/web/src/components/admin/vertraege-section.tsx` | modified | PV/Reststrom, Grundgebühr and Laufzeit columns hide in narrow cards; status select is narrower there |
| `apps/web/src/components/vertraege/vertrag-editor.tsx`, `mieterwechsel-form.tsx` | modified | Form root is an `@container`, grids use container breakpoints |
| `ai-docs/2026-12-07_1100_admin-tables-fit-card.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
Tailwind 4 container queries: `@container` on the table wrapper and on each form, `@max-4xl:md:hidden` on the secondary columns (hidden from md up while the container is under 896 px, still shown in the stacked phone layout), `@lg:` and `@4xl:` for the form grids. The hidden values stay editable in the opened row.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Container queries | More viewport breakpoints | The card width depends on the side panel, not only on the viewport |
| Hide secondary columns in narrow cards | Scroll only, or move the whole table to the stacked layout | Scroll alone hid the edit form; the stacked layout is a bigger change to a shared component |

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
Mock mode, admin login, open `/admin/projekte/p-2`, expand a Zähler and a Stromvertrag at a 1440 px and a 2000 px wide window: no horizontal overflow of the card.

## 8. Open questions and TODOs
- At 1440 px the Stromverträge table still scrolls sideways by about 90 px inside its card when the status select and partner name are long. Not checked with real data.
- Other tables that use `Table` now also get the scroll wrapper; the admin project list and the landlord tables were not re-checked.

## 9. Review focus
1. `data-table.tsx`: the new wrapper around every flat table.
2. Which columns are hidden in narrow cards.
