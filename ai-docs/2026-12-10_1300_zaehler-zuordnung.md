# Portal feedback round, PR 3: landlords pick each meter's usage and Wohnung

- **Date / time:** 2026-12-10 13:00
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** "continue the plan and do it all", PR 3 of the plan: a simple dropdown in step 2 for what a meter is for (Wohnung and which one, Allgemeinstrom, Wärmepumpe).
- **Status:** Done
- **Issues opened:** None

## 1. Summary
Step 2 has a "Nutzung" column. Editing a row offers Wohnung, Allgemeinstrom or Wärmepumpe; Wohnung opens a second dropdown of the Projekt's Wohnungen with "+ Wohnung anlegen". Saving needs a usage, and a Wohnung for a Wohnung meter. PV-Erzeugung and Summenzähler stay D4D's: shown read-only, the API answers 403 to a change. The API now accepts `art` (three values) and `wohnungId` from a kunde.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `packages/shared/src/index.ts` | modified | `ZAEHLER_ART_VERMIETER`, `ZAEHLER_ART_LABEL`, `WohnungDaten`, `wohnungInputSchema`; kunde schema gets optional `art`, `wohnungId` |
| `apps/api/src/validation/inputs.ts` | modified | Kunde shape allows the three kinds and `wohnungId` |
| `apps/api/src/services/zaehler.ts` | modified | 403 when a kunde changes the art of a D4D-only meter |
| `apps/api/src/openapi/document.ts` | modified | Route summaries |
| `apps/api/test/authz-matrix.test.ts` | modified | Old "kunde cannot set art" test replaced by own vs foreign Wohnung and the PV guard |
| `apps/web/src/components/onboarding/schritt-zaehler.tsx` | modified | Nutzung column and picker |
| `apps/web/src/lib/api/index.ts`, `http.ts` | modified | `api.wohnungen.list/create` (routes existed) |
| `apps/web/src/lib/mock/*` | modified | Mock Wohnungen, seed links flat meters, same rules as the API, storage key `v11` |
| `docs/API.md`, `docs/DECISIONS.md` | modified | Field rules, new decision superseding part of 2026-12-03 |

## 3. How it was implemented
No schema change. The service looks up the Wohnung in the Projekt before writing and answers 400 `validation` for a foreign or unknown id, for kunde and admin alike (admin used to get 409). Without the lookup, a foreign Wohnung that already has a meter hit the unique index first (409 `conflict`) while an unknown id gave 409 `in_use`: an existence probe the security review found. The guard for D4D-only kinds reads the row `for update` inside the update transaction, only when a kunde sends `art`. The UI leaves `art` and `wohnungId` out of the request for a D4D-only meter.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Landlord kinds: Wohnung, Allgemeinstrom, Wärmepumpe | All five kinds | PV and Summenzähler drive billing and are D4D's job (plan default) |
| "+ Wohnung anlegen" via `window.prompt` | A dialog component | Smallest change; the step already uses `window.confirm` |
| Lookup before writing, 400 for foreign or unknown | Rely on the foreign key | The unique index answered first for an occupied foreign Wohnung and leaked its existence |

## 5. Deviations from docs
Supersedes the `zaehler.art` / `zaehler.wohnung_id` admin-only rule of DECISIONS 2026-12-03 (new entry added).

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no new API routes)
- [x] `kunde` queries are scoped to the session user (projektAccess plus the composite foreign key)
- [x] Inputs validated with Zod
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
`npm run typecheck`; `npm test -w @d4d/api` (861 tests pass). Mock mode as Bernd, `/meine-daten/zaehler`: add a meter, pick Wohnung, save without a Wohnung shows "Wohnung wählen", "+ Wohnung anlegen" creates and selects it, the row reads "Wohnung: Whg 9"; editing PV-Erzeugung shows the usage as text. Done in this session.

## 8. Open questions and TODOs
- The open points of step 2 do not flag meters without a usage yet.
- Admin Zähler form keeps its own "Unterzähler" label; the landlord sees "Wohnung".

## 9. Review focus
1. `apps/api/src/services/zaehler.ts`: the D4D-only guard and the Wohnung lookup.
2. `apps/api/src/validation/inputs.ts`: the kunde shape.
