# Portal feedback round, PR 1: quick wins

- **Date / time:** 2026-12-10 11:35
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 (one security-reviewer agent)
- **Task given:** A feedback list of nine items, turned into a five-PR plan that P1a6 pasted back with "start with PR 1": remove the login intro text, simplify the onboarding stepper and drop "Schritt", step 5 only done after steps 1 to 4, remove the price source paragraph in step 3, Dashboard without the journey, remove Fragen & Antworten.
- **Status:** Done
- **Issues opened:** None. Resolves #48.

## 1. Summary
The landlord view is simpler. The login page shows only the welcome heading. The stepper shows a circle and a label per step (check when done, a ring on the next open step) without pills or "Schritt N". "Kundenportal & Abrechnung" counts as done only when the four steps before it are done and the portal is unlocked. The Dashboard shows only the onboarding figures and the service cards; the 6-step journey card is gone, which settles #48. Fragen & Antworten (route, navigation item, floating button, chat panel) is removed until it comes back as its own feature.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/app/login/login-view.tsx` | modified | Intro paragraph removed |
| `apps/web/src/components/vertraege/standard-konditionen.tsx` | modified | Price source paragraph removed, badge kept |
| `apps/web/src/components/ui/stepper.tsx` | modified | Done / next / upcoming circles, no pill or "Schritt" on desktop, "N von 5" in the compact view |
| `packages/shared/src/index.ts` | modified | `stepState` gates `portal` on the four earlier steps |
| `apps/api/test/abschlag.test.ts` | modified | Test for the gate |
| `apps/web/src/lib/onboarding-stand.ts` | modified | Step 5 lists the earlier steps still open |
| `apps/web/src/app/(portal)/(kunde)/uebersicht/view.tsx` | modified | Journey card and its state removed |
| `apps/web/src/lib/content.ts` | modified | `STEP_1` and the journey `actions` removed (no users left) |
| `apps/web/src/components/uebersicht/onboarding-stats.tsx` | modified | Comment only |
| `apps/web/src/app/(portal)/(kunde)/fragen-antworten/*` | deleted | Route |
| `apps/web/src/components/chat/chat-panel.tsx` | deleted | Only used by that route |
| `apps/web/src/components/shell.tsx` | modified | Navigation item and floating help button removed |
| `apps/web/src/middleware.ts` | modified | Matcher entry for the removed route |
| `apps/web/src/lib/mock/rag.ts` | modified | FAQ links point at `/uebersicht` |
| `AGENTS.md`, `docs/ARCHITECTURE.md`, `docs/DESIGN.md`, `docs/DECISIONS.md` | modified | Core sections, pages, Stepper row, new decision |

## 3. How it was implemented
`Stepper` derives the "next" step itself (first step not erledigt), so its two callers (`meine-daten/view.tsx`, admin `onboarding-panel.tsx`) are unchanged. The viewed step keeps `aria-current` and gets a bold label instead of a dark circle, so a done step always shows its check. A connector is brand only when both neighbours are done. `stepState` computes the four booleans once and ANDs them into `portal`; nothing else reads `portal` for access, the nav lock still uses `portalFreigeschaltet`. `offenePunkte("portal")` names the earlier open steps, so an early unlocked portal no longer shows an open step with nothing to do.

Security review (security-reviewer agent): no findings in this diff; `stepState` feeds no authorization. It noted an older gap: `/zaehler`, `/reststrom`, `/immobilien`, `/wohneinheiten` and `/abrechnung` are not in the middleware matcher, so only the client and the API gate them.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Keep the service cards and "Termin buchen" on the Dashboard | Only the four figures | Open question 5 of the plan, unanswered; the default stated there was keep |
| Keep FAQ and `JOURNEY` copy and `lib/mock/rag.ts` | Delete the whole chat stack | The mock `Api.chat` contract uses them; removing it is a wider cleanup |
| Branch `backend/portal-feedback-quick-wins` | `frontend/...` as in the plan | The PR touches `packages/shared` and `middleware.ts`, backend-lane paths |
| Compact stepper keeps its state pill | No pill | One pill on phones carries the state the hidden circles show on desktop |

## 5. Deviations from docs
`docs/DECISIONS.md` 2026-11-20 ("Kunden see the journey step") and the Fragen & Antworten parts of two 2026-11-09 entries are superseded by the new entry. DESIGN.md updated to match.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no API routes changed)
- [x] `kunde` queries are scoped to the session user (no queries changed)
- [x] Inputs validated with Zod (no inputs changed)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
- `npm run typecheck`; `cd apps/api && npx tsx --test test/abschlag.test.ts` (17 pass).
- Mock mode (`web-mock-quick-wins` in `.claude/launch.json`, port 3100), `/demo`, "Als Vermieter ansehen" (Bernd): Dashboard shows only the figures and service cards, no Fragen & Antworten in the navigation. `/meine-daten` at 1600 px: step 1 ring, steps 2 to 4 checks, step 5 grey with its number although the portal is unlocked. Step 3 has no price source paragraph. `/fragen-antworten` answers 404. `/login` shows only the heading. No console errors besides the 404. Done in this session.

## 8. Open questions and TODOs
- The Dashboard keeps the service cards; drop them if P1a6 wants only the four figures.
- The mock chat API, `lib/mock/rag.ts` and the FAQ copy have no UI now.
- Landlords whose portal D4D unlocked early now see "3 von 5" or similar on the Dashboard instead of 5 of 5.
- `.claude/launch.json` in the main checkout got a `web-mock-quick-wins` entry for this worktree; not part of this PR.
- PRs 2 to 5 of the plan are not started.
- Existing gap from the review: five kunde pages are missing from the middleware matcher (not fixed here).

## 9. Review focus
1. `stepState` in `packages/shared/src/index.ts`: the gate also changes the admin onboarding panel and the "N von 5" counts.
2. `components/ui/stepper.tsx`: look and the compact view on a phone.
