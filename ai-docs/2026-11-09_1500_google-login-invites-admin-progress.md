# Google login, invitations, admin progress, simpler overview

- **Date / time:** 2026-11-09 15:00
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** Customers sign in with Google or email. Admins see each customer's completion progress, send invitations, and need 2FA. Reduce information on the customer overview.
- **Status:** Partially done
- **Issues opened:** None

## 1. Summary
Auth moves from Better Auth to Supabase Auth (decided by the human, recorded in `docs/DECISIONS.md`). In the mock phase the full flows work in the browser: Google sign-in, email sign-in, invite-only registration with a link (password or Google), an admin Einladungen page, per-customer progress and account status for admins, and the existing admin TOTP gate. The customer Übersicht has fewer blocks. Real Supabase wiring is not done.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `docs/DECISIONS.md` | modified | New entry: Supabase Auth supersedes Better Auth |
| `AGENTS.md`, `docs/ARCHITECTURE.md`, `README.md`, `apps/api/src/index.ts` | modified | Better Auth wording replaced by Supabase Auth |
| `packages/shared/src/index.ts` | modified | `sectionState` and `projektProgress` moved here; invitation types and schema; `konto` and `progress` on `ProjektListItem` |
| `apps/web/src/lib/api/index.ts` | modified | Contract: `loginWithGoogle`, `invitation`, `register`, `registerWithGoogle`, `admin.invitations`, `admin.invite` |
| `apps/web/src/lib/mock/api.ts`, `seed.ts`, `store.ts` | modified | Mock implementation; seed adds a third project with an open invitation; store key bumped to v2 |
| `apps/web/src/app/login/login-view.tsx` | modified | Google button, E-Mail below it |
| `apps/web/src/app/registrieren/*` | added | Registration page for invite links |
| `apps/web/src/app/(portal)/admin/(console)/einladungen/*` | added | Admin invitations page |
| `apps/web/src/app/(portal)/admin/(console)/projekt-liste.tsx`, `projekte/[id]/projekt-detail.tsx` | modified | Progress, account status, invite shortcut |
| `apps/web/src/components/shell.tsx` | modified | Einladungen nav item; limited nav without 2FA now filters by href |
| `apps/web/src/components/uebersicht/service-cards.tsx`, `app/(portal)/(kunde)/uebersicht/view.tsx` | modified | Two cards instead of three, step details collapsed, one action per step |
| `apps/web/src/app/demo/*` | added | Guided `/demo` page: one-click sign-in per role, reset. Hidden (404) when `NEXT_PUBLIC_API_MODE=http`. Not covered by the middleware matcher, so it is public in mock mode |
| `apps/web/src/components/google-button.tsx`, `progress-meter.tsx`, `status-badge.tsx` | added / modified | Shared UI |

### Later in the same session
- Übersicht: step list and step detail merged into one collapsible card, Gesamtfortschritt bar removed, help and open items as slim rows (`uebersicht/view.tsx`, `service-cards.tsx`).
- Sidebar shows the completion of "Meine Daten" as a subtle percentage (`shell.tsx`, `active-projekt.tsx`).
- Multi-building landlords: `Api.projekte.listMine()` and `mine(id)`, an active-project context and a project switcher (`components/active-projekt.tsx`, `projekt-switcher.tsx`), a second seed project for the demo landlord. See the 2026-11-09 DECISIONS entry.
- Seven customer sections added as routes: `/dashboard`, `/immobilien`, `/wohneinheiten`, `/abrechnung`, `/zaehler`, `/reststrom` (`components/portal/*`), locked in the nav until the active project reaches Kundenportal. `/uebersicht` is labelled Onboarding. The six routes are gated by the existing server layout of the `(kunde)` group; `middleware.ts` was not changed and does not list them.
- Onboarding and Dashboard merged into `/uebersicht` (labelled Dashboard); the separate `/dashboard` route was removed. Corrects the seven-section bullet above.
- Meine Daten is now one page per section (`/meine-daten/basisdaten`, `mieter`, `weitere-zaehler`, `preise`, `steuer`, `bemerkung`) with a step bar and Zurück/Weiter links; `/meine-daten` redirects to the first. The sidebar sub-nav links to the pages. The admin project detail still uses the single long page. Old anchor links (`#section-x`) were replaced everywhere in the web app.
- `/demo` page with one-click sign-in per role. Mock store key is now v4.
- Not done: admin "Neues Projekt", attaching a second project to an existing landlord by invitation, project id on Termine and chat, mobile switcher only briefly checked, sidebar scroll on very short windows only briefly checked.

## 3. How it was implemented
Progress is computed in `packages/shared` so the future API and the UI use the same rule: only the four required sections count. Invitations hold a random token; the registration page can only read email, name and object from it. Resending replaces the open invitation, so one valid link exists per project. Admin 2FA is the existing mock TOTP gate (middleware, server layout, mock API); Google login for an admin still goes through it.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Supabase Auth | Keep Better Auth with its Google provider | Human chose Supabase |
| Mock first, no `@supabase/*` packages yet | Wire real Supabase blind | No project URL or keys, and nothing could be verified |
| Google login only for invited users | Open sign-up | Matches the invite-only product rule |
| Quick question box and chips removed from Übersicht | Keep all three cards | Feedback: too much information on overview |

## 5. Deviations from docs
`AGENTS.md` Section 5 and `docs/ARCHITECTURE.md` were changed to Supabase Auth with explicit human approval (DECISIONS entry above). `docs/DESIGN.md` is still a skeleton and was not filled in.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no API routes added; mock admin methods call `needAdmin()`)
- [x] `kunde` queries are scoped to the session user (unchanged)
- [x] Inputs validated with Zod (invite input, registration password)
- [x] No secrets or real customer data committed (demo data on `.test` domains)
- [x] No schema change (shared types only; no Drizzle schema exists yet)

## 7. How to test / verify
`npm run dev:web`. Checked in the browser: Google login lands on Übersicht; admin without 2FA is sent to `/admin/2fa`, enrolling opens the console; the project list shows progress and account status; resending an invitation replaces the old one; registration rejects a short password, accepts a valid one, signs in, and the link is then invalid. `npx tsc --noEmit` passes. Not tested: mobile layout of the new pages, dark or reduced-motion, real Google, real TOTP.

## 8. Open questions and TODOs
- Supabase wiring needs a project URL and keys: Google provider, `@supabase/ssr` session cookie replacing the plain mock cookie, middleware swap, MFA TOTP with a real QR code.
- Hard requirement for the real backend: an invite token must be single use, expire, and be stored hashed; the mock stores it in plain text.
- Security review findings to carry into the real backend:
  - Bind Google sign-in and registration to the verified invited email, and keep TOTP (aal2) required for admins who use Google.
  - Invitation tokens: hashed, expiring, rate-limited, atomically single use, Zod-validated, identical errors for unknown, used and expired.
  - `acceptInvitation`: enforce unique email and check the project has no owner; reject registration when a session already exists.
  - Audit-log invitations; set the password policy server-side; no password for Google-only accounts.
  - The mock API, demo token and demo credentials are not gated by `NEXT_PUBLIC_API_MODE` (`lib/api/index.ts`, `login-view.tsx`), so they would ship in a production bundle. Gate them before any deployment.
- "In admin overview of billing section" in the feedback notes was not implemented: unclear what is wanted.
- RAG feedback: the mock retrieval only answers from the repo FAQ and journey text and hands off to a human otherwise. The real service needs the same guardrails (no customer-specific prices or contract promises, sources shown, human handoff) before it is trained on anything else.
- The Figma file was read as a design system board only; no screens were redesigned.

## 9. Review focus
1. The decision to supersede Better Auth.
2. Invitation handling in `apps/web/src/lib/mock/api.ts` as the model for the real endpoints.

### Addendum: direction change at the end of the session
- The human replaced the auth and backend decisions made earlier today: Express API, JWT with Redis refresh tokens, no OAuth, tenants and installers as roles, Hetzner with Docker Compose, BullMQ jobs, synthetic data, k6 performance target. See the three new entries at the top of `docs/DECISIONS.md`. `AGENTS.md`, `docs/ARCHITECTURE.md`, `README.md` and the comments in `apps/api/src/index.ts` were updated to match. No code was migrated yet: `apps/api` is still the Hono skeleton and the mock Google login is still in `apps/web`.
- The "Supabase" items in Section 8 and the Supabase wording in Section 1 are outdated.
- "Termin buchen" in the Dashboard header now uses the quiet glass button. The card edge fix is still open.
