# Abrechnung corrections from the audit (findings 1 to 4)

- **Date / time:** 2026-12-08 11:07
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** "Yes, fix 1 to 4" on a repo audit: double-counted consumption at period boundaries, Abschläge erased by "übernehmen", unknown Umsatzsteuerpflicht shown as "Nein", signed contracts without a start date left off the billing.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
Four billing correctness fixes. Periods that meet now share one reading, so no kWh is billed twice. A signed contract without a start date stays on the sheet with a red "Vertrag von" cell and blocks the invoices. Applying the standard conditions no longer sets a formula Abschlag to null. An unanswered Umsatzsteuerpflicht stays unanswered in the web and keeps readiness open.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `packages/shared/src/abrechnung.ts` | modified | `standAmBeginn`, `vertragsbeginn_fehlt`, `zeitraumImJahr` keeps signed contracts without `von`, `vertragVon` nullable |
| `packages/shared/src/index.ts` | modified | `steuerSchema.umsatzsteuerpflichtig` nullable |
| `apps/api/src/services/stromvertrag.ts` | modified | `uebernehmeKonditionen` keeps the Abschlag when the formula returns null |
| `apps/api/test/abrechnung.test.ts` | modified | 3 new tests, one fixture marked unsigned |
| `apps/api/test/onboarding.test.ts` | modified | 1 new test |
| `apps/web/src/components/admin/abrechnung/abrechnung-sheet.tsx` | modified | "Vertrag von" turns red on `vertragsbeginn_fehlt` |
| `apps/web/src/components/meine-daten/sections.tsx` | modified | `UmsatzsteuerField` select replaces the switch |
| `apps/web/src/components/onboarding/schritt-basisdaten.tsx` | modified | uses `UmsatzsteuerField` instead of the Kleinunternehmer switch |
| `apps/web/src/components/meine-daten/admin-sections.tsx` | modified | shows "Nicht angegeben" for null |
| `apps/web/src/lib/api/http.ts` | modified | no longer maps null to false |
| `apps/web/src/lib/mock/onboarding.ts`, `abrechnung.ts`, `api.ts`, `bereitschaft.ts` | modified | mock follows the API rules |
| `apps/web/src/lib/onboarding-content.ts` | modified | help text matches the select |
| `apps/web/src/lib/onboarding-stand.ts`, `packages/shared/src/index.ts` (`stepState`), `apps/api/test/abschlag.test.ts` | modified | Basisdaten step stays open until the VAT question is answered (found by the security review) |
| `docs/DECISIONS.md` | modified | new entry |

## 3. How it was implemented
- Finding 1: the start reading is `standZumEnde(day before start) ?? standZumStart(start)`. The previous period ends on the earliest reading on or after its last day, so the next one starts on the same reading.
- Finding 4: `zeitraumImJahr` returns the year from 1 January for a signed contract with `von` null; `problemeFuer` adds `vertragsbeginn_fehlt`, which `erstellbar` already treats as blocking.
- Finding 2: one condition `abschlag !== null` in the service; `?? v.monatlicherAbschlag` in the mock.
- Finding 3: nullable shared schema, a three-way select, mock readiness says "Umsatzsteuerpflicht nicht angegeben." like the API. The security review then found that null passed the onboarding step check; `stepState` and `offenePunkte` now require an answer.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Start reading from the previous period's end reading | Split consumption between tenants by days | Smallest change, readings stay real values |
| Missing start date: position from 1 January plus a blocking problem | Drop the contract with a warning elsewhere | The sheet already shows problems per cell |
| Select with "Bitte wählen" | Keep the switch and add a "not stated" hint | A switch cannot show three states |

## 5. Deviations from docs
None. `docs/DECISIONS.md` has the new rules.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no new routes)
- [x] `kunde` queries are scoped to the session user (unchanged)
- [x] Inputs validated with Zod (the API input already allowed null)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
- `npm run typecheck`, `bash scripts/check-routes.sh`
- `TEST_DB_PORT=55433 npm test -w @d4d/api`: 844 pass
- Mock (port 3001): admin project page, "Steuerliche Angaben" > Bearbeiten, choose "Bitte wählen", save: shows "Nicht angegeben" and readiness "Umsatzsteuerpflicht nicht angegeben."

## 8. Open questions and TODOs
- Recalculated earlier years may get a different start reading than before. Frozen invoices are not touched. Not checked against real data.
- The red "Vertrag von" cell and the onboarding select were not clicked through in the browser; only the admin Steuer section was.
- Not checked in http mode.

## 9. Review focus
1. `standAmBeginn` in `packages/shared/src/abrechnung.ts`: the reading rule changes every position's start.
2. Signed contracts without `von` now appear on the sheet and block the year until fixed.
3. Kunden with null VAT status now see an empty select instead of "Nein".
