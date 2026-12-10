# Portal feedback round, PR 2: Basisdaten in two columns, all required

- **Date / time:** 2026-12-10 12:15
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** "continue the plan and do it all", PR 2 of the plan: split step 1 into a customer column (Kundenname, Kontakt, Rechnungsadresse, Steuerliche Angaben) and an object column (Objektadresse); everything required except the notes.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
Step 1 shows two columns, "Kunde" and "Objekt", with Bemerkungen below. The billing address is a checkbox "Identisch mit Objektadresse" (ticked when it equals the object address); unticked, its four fields are required. The tax questions moved from their own section into the customer column. "Noch zu erledigen" now names Kundenname, Telefon and E-Mail separately instead of "Kontakt".

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/components/onboarding/schritt-basisdaten.tsx` | modified | Layout, checkbox, schema switch |
| `apps/web/src/lib/onboarding-stand.ts` | modified | Finer names for missing Basisdaten parts |
| `apps/web/src/components/ui/prefilled-field.tsx` | deleted | Its only user was the old billing address |
| `docs/DESIGN.md` | modified | Step 1 layout, component row removed |

## 3. How it was implemented
`useSectionForm` reads its schema on every render, so the form passes `basisdatenSchema` (all four billing parts required) when the box is unticked and a variant with a free-text billing address when ticked. Ticking empties the billing fields; the existing `withRechnungsFallback` copies the object address on save, as before. Same save path and same three section forms (basisdaten, steuer, bemerkung).

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Checkbox for the billing address | Keep the grey prefilled fields | Open question 1 of the plan, default taken; a ticked box is a clear "filled in" |
| Reststromtarif upload not required | Make it required | Open question 2, default taken; the landlord upload was removed 2026-11-17 |

## 5. Deviations from docs
None. DESIGN.md updated.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes changed)
- [x] `kunde` queries are scoped to the session user (no queries changed)
- [x] Inputs validated with Zod (client form only; the API keeps its own validation)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
`npm run typecheck`. Mock mode as Bernd, `/meine-daten/basisdaten` at 1600 px: two columns; untick "Identisch mit Objektadresse", type a phone, Enter: the four billing fields show "angeben" errors; tick again, Enter: "Basisdaten gespeichert" and the open points disappear. Done in this session.

## 8. Open questions and TODOs
- Not checked on a phone width.
- The preview config `web-mock-quick-wins` in the main checkout's `.claude/launch.json` now runs from inside the worktree; before, Tailwind scanned the main checkout and missed new classes.

## 9. Review focus
1. `schritt-basisdaten.tsx`: the schema switch and the ticked state on load (equal or empty billing address).
