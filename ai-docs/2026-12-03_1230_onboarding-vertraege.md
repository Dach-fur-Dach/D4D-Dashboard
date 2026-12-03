# Onboarding in five steps with one contract per Zähler

- **Date / time:** 2026-12-03 12:30
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 orchestrating; workflow agents on Opus 5.5 (wave 1: release check, design system, schema) and Sonnet 5.5 (wave 2 resume, integrator, security reviewer)
- **Task given:** Rebuild the landlord onboarding after the existing D4D onboarding flow (`app.dachfuerdach.de/onboarding`, screenshots from P1a6) in five steps, with one electricity contract per meter (brief `briefing-dashboard-onboarding.md`): standard conditions set by D4D and copied into each contract, estimated consumption and a calculated Abschlag per contract, tenant history, contracts for meters without a tenant, `/abrechnung` and `/wohneinheiten` per contract, admin standard conditions and contract list. UI: professional, flat, full width up to 2560 px, solid-colour progress bars, look of `dachfuerdach.de/investoren`. Also check why the password reset link and admin "Projekt anlegen / löschen" were not visible.
- **Status:** Done on branch `backend/onboarding-vertraege` (not pushed, not checked against real Supabase)
- **Issues opened:** #48 (merge or keep separate: 6-step journey and 5-step onboarding)

## 1. Summary
The 5-step onboarding replaces the `/meine-daten` sections. Contracts hang on a Zähler with a Belegung history (migration 0005, approved by P1a6). `berechneAbschlag` implements the approved formula. Admin got Standardkonditionen, Stromverträge and Installation sections and a "Projekt anlegen" button. The release check found that PR #46 had already put the reset link and admin create and delete on `dev` on 2026-12-02; the "45 commits ahead" in the plan came from a stale local `dev`. The "Demo-Modus" note in the sidebar showed in every build; at P1a6's request it is now removed entirely (the demo hints on the login and password reset pages stay). After the security review, kunden can no longer set the Zähler art, the Wohnung link or the Service-Modell, and migration 0005 flags fewer contracts as manual.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/drizzle/0005_vertrag_je_zaehler.sql`, `meta/*`, `src/db/schema/*` | added / modified | `belegung`, contract on `zaehler`, status, consumption, flags, `pv_anteil_prognose`, installation fields, `abschlag_default` dropped, data moved |
| `apps/api/src/services/*`, `routes/projekt.ts`, `validation/inputs.ts`, `openapi/*` | modified / added | Belegung, Mieterwechsel, contracts, standard conditions, installation routes; role-split inputs |
| `apps/api/test/*` | modified / added | 669 tests incl. authz matrix for the new routes and admin-only fields |
| `packages/shared` | modified | Onboarding steps, `stepState`, `berechneAbschlag`, contract and Belegung types, readiness check |
| `apps/web/src/components/ui/*`, `globals.css`, `shell.tsx`, `progress-meter.tsx` | modified / added | Flat design tokens, Stepper, StepCard, StepSection, DataTable, FaqBlock, PrefilledTextField, StepNav, StatusSelect, no gradients |
| `apps/web/src/app/(portal)/(kunde)/meine-daten/*`, `components/onboarding/*`, `lib/onboarding-content.ts` | added / modified | Steps 1 to 5 with FAQ |
| `apps/web/src/components/vertraege/*`, `components/portal/views.tsx` | added / modified | Shared contract editor, `/abrechnung` and `/wohneinheiten` per contract |
| `apps/web/src/app/(portal)/admin/*`, `components/admin/*`, `uebersicht/*` | modified / added | Admin sections, list with onboarding progress, overview links |
| `apps/web/src/lib/api/*`, `lib/mock/*` | modified / added | HTTP and mock implementations, 10-meter seed, mock key v7 |
| `apps/web/public/downloads/*` | added | Placeholder templates |
| `docs/DECISIONS.md`, `DATABASE.md`, `API.md`, `DESIGN.md` | modified | Decision entry 2026-12-03, model, routes, design direction |
| `ai-docs/2026-12-03_1230_onboarding-vertraege.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
Two workflows. Run 1: wave 1 in worktrees (A release check, D design system, B1 schema and shared contract), then wave 2 (B2 API and mock, C1 flow, C2 contracts, C3 admin) built on the wave 1 branches. All four wave 2 agents stopped on the 5-hour usage limit at 10:15 with work uncommitted. Run 2 (Sonnet, at P1a6's request) resumed each agent in its own worktree, then an integrator merged everything into `backend/onboarding-vertraege`, removed dead code, ran all checks and walked the flow in mock mode in the browser pane at 1280, 1920, 2560 and 390 px. A `security-reviewer` agent reviewed the diff; the orchestrator fixed its findings.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Contract on `zaehler`, tenant in `belegung` | Keep contract on `wohnung` | Allgemeinstrom and Wärmepumpe have no Wohnung; brief chain Zähler, Belegung, Vertrag |
| Abschlag = ceil(Grundgebühr + kWh × (pvAnteil × PV + (1 − pvAnteil) × Netz) / 12) | PV price only | Approved by P1a6 |
| Kunden may edit standard conditions, contract status and per-contract prices | Admin only (security review, medium) | Brief item 4 says the customer may accept or edit them; recorded in DECISIONS |
| Zähler art, Wohnung link, Service-Modell admin-only | Leave kunde-writable | Brief: no usage field in the customer form; security review high finding |
| Journey and onboarding separate | Merge | P1a6 deferred to #48 |

## 5. Deviations from docs
- Schema change (0005) approved by P1a6 in chat on 2026-12-03, recorded in `docs/DECISIONS.md`.
- `docs/DESIGN.md` changes the visual direction (flat, investor page) by P1a6's instruction.
- Wave 2 and later agents ran on Sonnet 5.5 at P1a6's request.
- After the local walk-through P1a6 asked for a far subtler version of the old page gradient. `.sky` now paints a static, faint warm-to-sky wash; `docs/DESIGN.md` names it as the only allowed gradient.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (`scripts/check-routes.sh` passes, authz matrix covers them)
- [x] `kunde` queries are scoped to the session user (child ids re-scoped through Zähler to the guarded Projekt)
- [x] Inputs validated with Zod (`.strict()`, role-split kunde and admin shapes)
- [x] No secrets or real customer data committed (`example.test` fixtures)
- [ ] No schema change: migration 0005, approved, not applied anywhere

## 7. How to test / verify
```bash
npm ci
npm run typecheck                         # passes
npm run lint -w @d4d/api                  # passes
bash scripts/check-routes.sh              # passes
npm run build:web                         # passes (integrator run)
TEST_DB_PORT=54377 npm test -w @d4d/api   # 669 pass, 0 fail
```
Browser: start "web-mock", sign in as the demo landlord, walk `/meine-daten` steps 1 to 5, create a contract with "Abweichende Preise", do a Mieterwechsel under `/wohneinheiten`, then check the admin project page.

## 8. Open questions and TODOs
- Migration 0005 was dry-run by B1 on a local Postgres with sample rows; the later status and `abschlag_manuell` changes were not re-run against sample data. Take a Supabase backup and run pre/post counts before applying.
- Not tested in http mode against real Supabase.
- Vercel: if the deployed site shows the mock, set `NEXT_PUBLIC_API_MODE=http` and the other `NEXT_PUBLIC_` variables and redeploy. Migration 0004 and RUNBOOK Section 7 are still to do on Supabase and Render.
- Low review findings left: kunden read all Zähler and contract columns (project-scoped); `belegung.von` can drift from the contract's `von`; a Wohnung with several meters keeps history on one meter.
- Placeholder downloads and the kickoff booking URL in `lib/onboarding-content.ts` need real values.
- Admin Stromverträge table scrolls inside its card at 1280 px. Seed contracts start 2027-01-01, so a Mieterwechsel before that is refused.
- `components/meine-daten/sections.tsx` and `section-frame.tsx` remain because the admin page still uses them.
- `backend/release-fixes` is merged here but has no PR of its own. Worktrees `.claude/worktrees/wf_a3af621e-0e0-*` and `onboarding-vertraege` can be removed after merge.
- #48 open.

## 9. Review focus
1. `apps/api/drizzle/0005_vertrag_je_zaehler.sql`: the data moves on real imported rows.
2. `apps/api/src/validation/inputs.ts` and `routes/projekt.ts`: kunde vs admin fields.
3. `packages/shared` `berechneAbschlag` and `stepState`.
4. `apps/web/src/components/vertraege/vertrag-editor.tsx` and `components/onboarding/*`.
