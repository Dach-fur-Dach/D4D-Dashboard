# Projekt anlegen: close the gaps in the admin flow

- **Date / time:** 2026-12-08 10:40
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** "the add a new project has some gaps in the process can you find them? and find all", then "fix all" on the list of nine gaps.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
The review found nine gaps in "Projekt anlegen": a new Vermieter was saved before the building, so a failed building left a Kunde behind; the API accepted an empty building and any Vertragsstatus; a used email gave a generic message; server field errors landed under keys no field showed; landlords with the same label collapsed in the dropdown; a landlord without email could be picked silently; the portal could be unlocked at creation; the same building could be created twice; nothing pointed at the next step. All nine are fixed. A new landlord and the building are now created in one transaction through a new admin route.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `packages/shared/src/index.ts` | modified | `VERTRAGSSTATUS_BEI_ANLAGE`, `adressSchluessel`; form schema limits the start status |
| `apps/api/src/validation/inputs.ts` | modified | `projektCreateInput` requires name or street and limits the status; `projektMitKundeCreateInput` |
| `apps/api/src/services/kunde.ts`, `projekt.ts` | modified | `insertKunde` and `insertProjekt` inside one transaction, duplicate address check under a Kunde row lock, `createProjektMitKunde` |
| `apps/api/src/routes/admin.ts`, `openapi/document.ts` | modified | `POST /admin/projekte`; the old route lets the service answer 404 |
| `apps/api/test/api.test.ts`, `authz-matrix.test.ts` | modified | Seven tests "registering a building"; matrix row for the new route |
| `apps/web/src/lib/api/index.ts`, `http.ts`, `errors.ts` | modified | `projekte.create(vermieter, input)`, `createKunde` removed from the web contract, 409 and issue paths mapped to form fields |
| `apps/web/src/lib/mock/api.ts` | modified | Same rules; checks run before anything is stored |
| `apps/web/src/components/ui/fields.tsx` | modified | `SelectField` accepts `{ value, label }` options |
| `apps/web/src/app/(portal)/admin/(console)/projekte/neu/neues-projekt-form.tsx` | modified | Landlords keyed by id, no-email hint, four start statuses with a hint, field errors from the server, next-step toast |
| `docs/API.md`, `docs/DECISIONS.md` | modified | Routes, error code `projekt_doppelt`, decision entry |
| `ai-docs/2026-12-08_1040_projekt-anlegen-gaps.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
`insertProjekt` locks the Kunde row (`FOR UPDATE`, 404 when missing), compares `adressSchluessel(strasse, hausnummer)` with the Kunde's other buildings and throws 409 `projekt_doppelt`, then inserts and audits. `createProjektMitKunde` runs `insertKunde` and `insertProjekt` in one transaction, so a refused building or a used email (unique index, 409 `conflict`) stores nothing. In the web, `projekte.create` takes `{ kundeId }` or `{ neu }`. A 409 means one rule per route (an existing Kunde can only hit the address rule, a new one only the email rule), so the HTTP client turns it into a field error without reading a code. API issue paths (`projekt.objektPlz`, or bare `objektPlz` on the old route) become form keys (`projekt.plz`).

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| New route `POST /admin/projekte` for Kunde plus building | Extend `POST /admin/kunden` with an optional building; delete the Kunde again on failure | One transaction is the only way nothing is left behind; the old route stays for existing Kunden and its tests |
| Start status at most Installation | Any status; only Beauftragung | Kundenportal unlocks pages that need meters and contracts; Installation still fits a building moved over from elsewhere. Chosen by the agent, open to review (DECISIONS) |
| Duplicate = same Kunde, street and number, spelling normalised | Also compare PLZ and Ort; warn instead of refuse | Import duplicates differed in town spelling; one Projekt is one building, so a refusal is safe |
| Map 409 by route in the client | Pass the error code through `ApiError` | No change to the shared request helper and its other 409 callers |

## 5. Deviations from docs
None. The start status rule is new and recorded in DECISIONS.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (`check-routes.sh` passes)
- [x] `kunde` queries are scoped to the session user (admin-only routes)
- [x] Inputs validated with Zod (strict, nested strict objects)
- [x] No secrets or real customer data committed (synthetic `example.test` addresses)
- [x] No schema change

## 7. How to test / verify
```bash
npm run typecheck && npm run lint -w @d4d/api
bash scripts/check-routes.sh
TEST_DB_PORT=54402 npm test -w @d4d/api   # 839 pass
```
Browser (done, mock mode on `web-mock-3001`, admin): the Vermieter select lists landlords by id with their email, the status select offers the four start statuses with a hint. Bernd Beispiel plus "beispielweg 4": error "Für diesen Vermieter gibt es schon ein Projekt an dieser Adresse." under Straße. New landlord "Test Anlage" plus "Lindenweg 4": redirect to the Projekt page, toast with the next steps, no console errors.

## 8. Open questions and TODOs
- P1a6 to confirm the start status rule (at most Installation).
- Not checked in http mode against Supabase; the API side is covered by the integration tests.
- Existing duplicate buildings from the sheet import are not touched.
- `POST /admin/kunden` is no longer called by the web; it stays as an API route.

## 9. Review focus
1. `apps/api/src/services/projekt.ts` `insertProjekt`: the lock and the duplicate check.
2. `apps/web/src/lib/api/http.ts` `projektAnlegenFehler`: the 409 per route assumption.
3. The start status rule in `inputs.ts` and `packages/shared`.

`security-reviewer` ran on the diff: no high or medium findings. Fixed: the Kunde row lock is `FOR NO KEY UPDATE` instead of `FOR UPDATE`, so it does not block foreign key checks on that row. Accepted and recorded: a PATCH of the address is not checked for duplicates; the web maps a 409 per route by status, which holds while `conflict` and `projekt_doppelt` stay out of `CODE_MESSAGES` in `http.ts`; the new-Kunde 409 confirms an email exists, admins only.
