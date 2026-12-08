# Mock audit gaps and the dead Reststrom link

- **Date / time:** 2026-12-08 11:12
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 (four Sonnet 5.5 subagents for the browser test round)
- **Task given:** "run a series of sonnet testing all main flows for both admin and kunde screens", then "Yes, fix both" on the two major findings: the Protokoll missing most actions, and "Reststromtarif verwalten" on `/reststrom` leading nowhere.
- **Status:** Done
- **Issues opened:** None

## 1. Summary
Four Sonnet testers walked the kunde, admin, auth and cross-role flows in mock mode. Two findings were major. In the mock API only Konditionen, Netz, Installation, Zähler, Verträge and Zählerstände wrote audit entries; project creation, Basisdaten, Bemerkungen, Vertragsstatus, invitations, sign-ins, password changes and project deletion did not, so `/admin/protokoll` looked empty in the demo. The real API already writes all of these. The mock now mirrors it. The `/reststrom` link pointed at the old `steuer` section, which lands on Basisdaten; landlords have no place to manage the Reststromtarif (upload removed 2026-11-17, admins set it in "Netz, Messung und Reststrom"), so the link is removed.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/lib/mock/api.ts` | modified | Audit entries for sections, Vertragsstatus, Projekt and Kunde anlegen, Projekt löschen, Einladung, sign-in, password change; per-Projekt log includes the owner's sign-ins |
| `apps/web/src/lib/mock/onboarding.ts` | modified | `audit` exported, `projektId` may be null |
| `apps/web/src/components/portal/views.tsx` | modified | "Reststromtarif verwalten" link removed |
| `ai-docs/2026-12-08_1112_mock-audit-gaps.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
The existing `audit` helper of `lib/mock/onboarding.ts` is reused everywhere. `saveSection` snapshots the section before the change and logs the changed top-level field names (or the section name for list sections), as `kunde` for `steuer` and `projekt` otherwise, like before for `preise` and `steuer`. `issueInvitation` takes the session and logs `kunde aendern ["einladung"]` like `services/einladung.ts`. `recordSignIn` mirrors `recordSignIn` in `services/audit.ts`: one `anmeldung anmelden` entry per user within 30 minutes, with `projektId` null; it runs when a kunde session opens and after an admin's TOTP check or TOTP setup. `projekte.audit(id)` also returns the owner's sign-ins, like `projektScope` in the API.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Remove the Reststrom link | Point it at Basisdaten; build a kunde tariff upload | No kunde page manages the tariff; an upload was removed by decision on 2026-11-17 |
| Mock Kunde entries keep the Projekt id | `projektId` null plus an entity id like the API | Mock entries have no entity id; the Projekt id keeps them on the Projekt page, as the mock already did for `steuer` |
| Field names only, no values | Old and new values | The API stores names only, by design |

## 5. Deviations from docs
None.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes changed)
- [x] `kunde` queries are scoped to the session user (mock only, unchanged access checks)
- [x] Inputs validated with Zod (unchanged)
- [x] No secrets or real customer data committed (test values `example.test`)
- [x] No schema change

## 7. How to test / verify
- `npm run typecheck`
- Mock mode: `/demo`, reset, "Als Vermieter ansehen", `/reststrom` has no "Reststromtarif verwalten" link. Save Basisdaten. Sign out, "Als Admin ansehen", set up 2FA, create a Projekt with a new Vermieter, "Vermieter einladen", change "Schritt im Vertrag". `/admin/protokoll` lists: Anmeldung, Projekt geändert (kontakt, rechnungsadresse), Vermieter angelegt, Projekt angelegt, Vermieter geändert (einladung), Projekt geändert (vertragsstatus). Done in this session on a worktree dev server, no console errors.

## 8. Open questions and TODOs
- Not fixed, from the same test round (minor): raw English field keys in audit details, Telefon and Zählernummer accept any text, Zählerstand end below start is accepted, Projekt without street shows only its PLZ, a second invite replaces the first silently, journey vs onboarding step counters (#48), stale Dashboard copy after onboarding, inconsistent number and date formats.
- Saving Basisdaten logged `rechnungsadresse` although only the phone was typed: the form stores the prefilled fallback. Not checked further.
- The admin sign-in after a TOTP check (second login) was not clicked through; the TOTP setup path was.
- Work was done in a separate worktree (`../d4d-mock-audit-gaps`) because another session was committing in the main checkout on `backend/abrechnung-korrekturen`. That branch also changes `lib/mock/api.ts` and `AI_LOGS.md`, so expect a small merge conflict.
- During setup this session briefly created a branch in the main checkout, which moved that session's HEAD; it was switched back before any commit landed.

## 9. Review focus
1. `apps/web/src/lib/mock/api.ts` `saveSection`: the before snapshot and the entity choice.
2. `recordSignIn`: dedupe window and the three places it runs.
