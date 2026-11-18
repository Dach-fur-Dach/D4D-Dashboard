# Admin project detail: read-only sections with an edit button

- **Date / time:** 2026-11-18 17:16
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Make the project data easier to read on the admin side, so the admin clicks an edit button to change things. Then merge into `dev` on approval, after pulling the latest `dev`.
- **Status:** Done (PR into `dev`, merge waits for the human's approval)
- **Issues opened:** None

## 1. Summary
The admin project detail page showed all six sections as open forms with large input boxes. Each section now shows its data as a compact read-only list or table, with "Nicht angegeben" for empty values. A "Bearbeiten" button opens the existing form for that section; "Abbrechen" or a successful save returns to the read view. The landlord view (`/meine-daten`) is unchanged.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/components/meine-daten/admin-sections.tsx` | added | Read-only summaries per section, read/edit toggle, `AdminSections` |
| `apps/web/src/components/meine-daten/section-frame.tsx` | modified | Header extracted as `SectionHeader` (with optional action slot), optional `onCancel` button; unused `adminOnlyNote` prop removed |
| `apps/web/src/components/meine-daten/sections.tsx` | modified | Forms pass an optional `onCancel` to the frame; `AllSections` removed (only the admin page used it) |
| `apps/web/src/app/(portal)/admin/(console)/projekte/[id]/projekt-detail.tsx` | modified | Uses `AdminSections` |

## 3. How it was implemented
`AdminSection` keeps an `editing` flag per section. In read mode it renders `SectionHeader` with a "Bearbeiten" button and a summary: Basisdaten as label and value pairs (address on one line, mailto and tel links, "Wie Objektadresse" when the billing address matches), Mieter and Weitere Zähler as tables (horizontal scroll on narrow screens), Preise with German number format and units, Steuer with Ja/Nein and the tariff file, Bemerkungen with the internal note in its highlighted box. In edit mode it renders the existing `SingleSection` form with `onCancel`, and its `onSave` closes the form after the save resolves. A failed validation or API error keeps the form open, as before. Values are read defensively (`null`, `undefined` or blank all show "Nicht angegeben"), because imported projects can hold NULL where the web types say string.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Edit per section | One global edit mode for the whole page | Matches the existing per-section save; smaller blast radius |
| Admin-specific section descriptions in the read view | Reuse the landlord wording ("Ihr Kontakt") | The admin reads someone else's data |
| Only the admin page changes | Read view for landlords too | Not asked for |

## 5. Deviations from docs
None. `docs/DESIGN.md` lists a key-value list and a table as core components, which this uses.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes)
- [x] `kunde` queries are scoped to the session user (no queries)
- [x] Inputs validated with Zod (unchanged forms and schemas)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
```bash
npm run typecheck   # passes
```
Checked in the browser in mock mode (synthetic seed, demo admin, port 3001 because another session held 3000): `/admin/projekte/p-1` shows all six read views; Basisdaten "Bearbeiten" opens the form; changing the phone number and saving returns to the read view with the new value; Preise "Bearbeiten" then "Abbrechen" closes without saving; no console errors. Not checked in http mode against Supabase data.

## 8. Open questions and TODOs
- Not checked against real imported data in http mode. Rows with NULL fields should show "Nicht angegeben"; worth a look on a sparse project.
- An open form is discarded without a prompt when "Abbrechen" is clicked with unsaved changes.
- The `security-reviewer` subagent was not run: no routes, queries or auth code changed. The internal note still only renders when `isAdminProjekt` is true, as before.

## 9. Review focus
1. `admin-sections.tsx` summaries: whether the shown fields and wording match what staff need.
2. `section-frame.tsx`: the header extraction must not change the landlord view.
