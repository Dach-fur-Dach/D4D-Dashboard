# Admin: register and delete a Projekt

- **Date / time:** 2026-11-25 14:45
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Branch from the latest `dev`. Give admins an easy form to register a new Projekt manually, with only the information needed and kept as loose as possible while the schema is relaxed, and a way to delete a Projekt.
- **Status:** Done (not checked in http mode against a real API; delete on real data needs a decision, see Section 10)
- **Issues opened:** None

## 1. Summary
Admins get a "Neues Projekt" button on `/admin` that opens `/admin/projekte/neu`. The form picks an existing Vermieter or creates a new one (Vorname, Nachname, E-Mail required; Telefon and Firma optional) and asks for the building: a Projektname or a Straße is the only must, address parts and Vertragsstatus are optional. The admin Projekt page gets a "Projekt löschen" box with a two-step confirmation. The API gets `DELETE /api/admin/projekte/:projektId`, which removes the Projekt with its Wohnungen and Zähler and refuses with `409 in_use` while any Stromvertrag exists.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/src/services/projekt.ts` | modified | `deleteProjekt()` with an audit entry `loeschen` |
| `apps/api/src/routes/admin.ts` | modified | `DELETE /admin/projekte/:projektId`, `requireRole("admin")` plus `projektAccess` |
| `apps/api/src/openapi/document.ts` | modified | Route listed in the OpenAPI document |
| `apps/api/test/api.test.ts` | modified | Delete cascades, keeps the Kunde, writes the audit; 409 with Stromverträge |
| `apps/api/test/authz-matrix.test.ts` | modified | Matrix row for the new route (fresh Projekt per call) |
| `docs/API.md` | modified | Admin route table |
| `packages/shared/src/index.ts` | modified | `KundeOption`, `neuerKundeSchema`, `neuesProjektSchema` |
| `apps/web/src/lib/api/index.ts` | modified | `projekte.create`, `projekte.remove`, `admin.kunden`, `admin.createKunde` |
| `apps/web/src/lib/api/http.ts` | modified | Calls the existing `POST /admin/kunden`, `POST /admin/kunden/:id/projekte` and the new DELETE |
| `apps/web/src/lib/api/errors.ts` | modified | German message for the 409 on delete |
| `apps/web/src/lib/mock/api.ts`, `apps/web/src/lib/mock/seed.ts` | modified | Same contract in mock mode; `kunden` list and an optional `projektname` in the mock store |
| `apps/web/src/app/(portal)/admin/(console)/projekte/neu/*` | added | Page and form |
| `apps/web/src/app/(portal)/admin/(console)/projekte/[id]/projekt-loeschen.tsx` | added | Delete box with confirmation |
| `apps/web/src/app/(portal)/admin/(console)/projekt-liste.tsx`, `.../projekte/[id]/projekt-detail.tsx` | modified | Button and delete box wired in |
| `ai-docs/2026-11-25_1445_admin-projekt-anlegen-loeschen.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
Creating needed no new API route: `POST /admin/kunden` and `POST /admin/kunden/:kundeId/projekte` already existed and every Projekt column except `kunde_id` is nullable since migration 0002. The form validates with the shared Zod schemas, checks a new Vermieter's email against the loaded Kunden list (the API would answer a duplicate with a bare 409), creates the Kunde first and keeps it selected, then creates the Projekt and opens its page. A failed Projekt step can be retried without creating the Kunde twice.

Deleting relies on the existing foreign keys: `wohnung` and `zaehler` cascade from `projekt`, `stromvertrag` restricts on `wohnung`. So a Projekt with Stromverträge (and therefore Abrechnungen) fails with Postgres 23503, which `errorHandler` already maps to `409 in_use`. The audit log has no foreign keys, so its entries for the deleted Projekt stay. The mock refuses the delete while `mieter` is not empty, the mock's equivalent of Stromverträge.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Refuse the delete while Stromverträge exist | Cascade through Stromverträge and Abrechnungen | Matches "Deletion is restricted from Kunde down to Stromvertrag" (DECISIONS 2026-11-10) and protects the imported real tenant data on the dev deployment |
| Keep the Kunde when its Projekt is deleted | Delete a Kunde with no Projekt left | A Kunde may own several buildings or already have a login; deleting a login-linked Kunde touches auth |
| Two existing calls from the web instead of one new combined route | `POST /admin/projekte` creating Kunde and Projekt in one transaction | No new route; the form keeps the created Kunde selected so a retry does not duplicate it |
| Kunde still needs Vorname, Nachname, E-Mail | Fully optional Kunde | The email is what links the landlord's login later; the API's `kundeCreateInput` already requires these three |
| Projektname or Straße required | Nothing required | An empty row would show as "Projekt" in the list and be hard to find again |

## 5. Deviations from docs
None. `docs/DECISIONS.md` 2026-11-09 noted that an admin "Neues Projekt" flow was not built; this builds it. No decision entry was added.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (`requireRole("admin")`, which also demands MFA, plus `projektAccess`)
- [x] `kunde` queries are scoped to the session user (the route is admin only; the authz matrix checks kunde A, kunde B and an admin without MFA)
- [x] Inputs validated with Zod (path id by `projektAccess`; create bodies by the existing schemas)
- [x] No secrets or real customer data committed (synthetic `example.test` data in tests and the browser check)
- [x] No schema change

## 7. How to test / verify
```bash
npm run typecheck                          # passes
npm run lint -w @d4d/api                   # passes
TEST_DB_PORT=54362 npm test -w @d4d/api    # 460 tests: 459 pass, 1 todo (bug #15)
```
Mock mode (no `.env.local`): `npm run dev:web`, open `/demo`, "Als Admin ansehen", any six digits for 2FA. On `/admin` click "Neues Projekt", submit empty (errors show), enter a bad PLZ (error shows), then create one: the Projekt page opens. Its "Projekt löschen" box deletes it and returns to the list; the Vermieter stays selectable under "Bestehender Vermieter". On the Musterstraße Projekt (has Mieter) the delete is refused with a message. All of this was checked in the browser pane.

## 8. Open questions and TODOs
- Not checked in http mode against a running API with Supabase. The http client code paths are covered only by typecheck, and the API side by the integration tests.
- The delete is permanent; there is no soft delete or undo. The audit log keeps the `loeschen` entry and earlier entries of the Projekt.
- A Kunde whose last Projekt was deleted stays in the database with no way to delete it from the UI.
- Error messages from the Projekt step that come back with API field names (`objektPlz`) show only in the toast, not next to the field.
- `npm ci` was run in this worktree because its `node_modules` predated the lockfile on `dev` (no dependency change). npm skipped install scripts (esbuild); tests ran fine.

## 10. Security review result
The `security-reviewer` subagent found nothing high or critical. Fixed after the review:
- **M2:** the delete relied only on the restrict key of `stromvertrag.wohnung_id`. `deleteProjekt()` now checks for Stromverträge itself and answers `409 in_use`; the key stays as a backstop.
- **L3:** the web client turned every non-400 error on delete (500, 429) into "still has Mieter". `ApiError` now carries the HTTP status and only a 409 gets that message.
- **Info:** the delete test now asserts that no Wohnung or Zähler row of the Projekt is left.

Left open, for P1a6:
- **M1:** a Projekt without Stromverträge but with Zähler data (MeLo, MaLo, numbers) is deleted for good with one confirmed click. The audit entry has no snapshot and the cascaded rows get no entries of their own. On the dev deployment with imported real data this needs a decision: allow as is, also block when meter data exists, or soft delete.
- **L4:** after a delete, the audit route answers 404 (it goes through `projektAccess`), so the history is only visible in the database.
- **L5:** the Vermieter dropdown loads the full unpaginated `GET /admin/kunden` (admin only) and keeps id, name and email.

## 9. Review focus
1. `deleteProjekt()` and the reliance on the restrict key: that no real Stromvertrag or Abrechnung can be removed through this route.
2. `neues-projekt-form.tsx`: the Kunde-first flow and the duplicate email check.
3. German copy of the form and the delete confirmation.
