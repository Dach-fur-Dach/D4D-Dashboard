# Email-first login with an emailed code

- **Date / time:** 2026-12-04 11:15
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Landlord login: the user enters the email first and we check it. A known email with a password gets a password field with "Passwort vergessen?". A first-time landlord confirms the email with a code sent through Supabase, then sets a password, and signs in with email and password from then on. Admins also enter a TOTP code, landlords do not. Answers from the question round: reveal whether an email is known (rate limited), replace the invite links, inline code for forgotten passwords, build real Supabase plus mock.
- **Status:** Done for the mock build (checked in a browser). The real Supabase flow is built and tested against stubs only (see Section 8).
- **Issues opened:** None

## 1. Summary
`/login` is now one flow: email, then the password, or (first login, forgotten password) a six-digit code by email and a new password, then the admin TOTP step. Two public API routes back it: `POST /anmeldung/status` and `POST /anmeldung/code`. The invite and reset link pages are removed. The mock build follows the same flow. This also carries the uncommitted mock code step from `2026-12-03_1407_password-link-email-code.md`, which it supersedes.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/src/services/anmeldung.ts`, `routes/anmeldung.ts` | added | Status check, login creation, code request, per-email limit |
| `apps/api/src/app.ts`, `http/rate-limit.ts`, `validation/inputs.ts`, `openapi/*` | modified | Router mounted, both routes in the strict policy, `anmeldungEmailInput`, OpenAPI entries |
| `apps/api/src/db/schema/auth.ts`, `db/setup.sql` | modified | `encrypted_password` on the Supabase-owned `auth.users` (read only as "is set"), test stand-in column |
| `apps/api/src/services/einladung.ts`, `config.ts` | modified | Notice email redirects to `/login` |
| `apps/api/test/anmeldung.test.ts`, `authz-matrix.test.ts`, `einladung.test.ts` | added / modified | 593 tests pass |
| `packages/shared/src/index.ts` | modified | `PASSWORD_LINK_TYPES` replaced by `ANMELDE_STATUS` |
| `apps/web/src/app/login/login-view.tsx` | modified | Six phases: email, password, confirm, code, newPassword, totp. Google button removed |
| `apps/web/src/app/passwort-setzen/*`, `passwort-vergessen/*` | deleted | Replaced by the login flow |
| `apps/web/src/lib/api/index.ts`, `http.ts`, `supabase-auth.ts` | modified | `checkEmail`, `sendLoginCode`, `verifyLoginCode`; `verifyEmailCode` via `verifyOtp` |
| `apps/web/src/lib/mock/api.ts`, `seed.ts`, `store.ts` | modified | Mock code flow keyed by email, reset records removed, storage key v7 |
| `apps/web/src/app/demo/demo-view.tsx`, `(portal)/admin/(console)/einladungen/einladungen-view.tsx`, `components/auth-card.tsx`, `middleware.ts` | modified | Links and copy, `AuthCard` removed (only `FormError` was still used), comment |
| `docs/DECISIONS.md`, `API.md`, `DESIGN.md`, `RUNBOOK.md` | modified | New decision, routes and errors, pages, Section 7 rewritten (templates, settings, test checklist) |
| `ai-docs/2026-12-04_1115_email-first-login.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
`anmeldeStatus` joins `auth.users` with `profile` and `kunde` by lower-cased email. A login with a password is `passwort`; a Kunde without a linked login (or linked to this login) and no password is `erstanmeldung`; anything else is `unbekannt`. `sendAnmeldeCode` creates the Supabase login for a first-time Kunde (`/auth/v1/admin/users`, `email_confirm: true`) and then calls `/auth/v1/otp` with `create_user: false`. The web verifies the code with `verifyOtp` (types `email`, `invite`, `signup`, because a login made by the admin notice is still unconfirmed), then `setPassword` runs the existing `updateUser` and `establishSession`, which links the Kunde. The mock stores the pending code in `sessionStorage` (10 minute expiry, 5 wrong tries, 3 resends) and creates the landlord's mock user at `setPassword`.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Reveal known or unknown email, rate limited | Neutral answer for unknown emails | P1a6's choice, better for a landlord who mistypes |
| Same code path for first login and forgotten password | Keep the reset link | One flow, no pages to maintain |
| API creates the confirmed login for a first-time Kunde | Admin invite creates it | Supabase sends codes only to existing logins, and sign-ups are off |
| Delete `/passwort-setzen` and `/passwort-vergessen` | Keep them for old links | Old invite and reset mails are replaced by the code flow |
| Admin "Einladen" kept as a notice email | Remove the button | P1a6 default pick, gives D4D a way to tell the landlord |

## 5. Deviations from docs
- Auth flow change in the mock and real flow (AGENTS.md Section 7): requested by P1a6 in chat on 2026-12-04, recorded in `docs/DECISIONS.md`.
- Two new public API routes outside `requireRole()`: marked `allowPublic`, covered by the authz matrix and the strict rate limit.
- Files deleted: the two old pages (replaced by this change).

## 6. Security and data checklist
- [x] All new routes use `requireRole()`: the two new routes are public on purpose (`allowPublic`), the check script passes
- [x] `kunde` queries are scoped to the session user (no session routes added)
- [x] Inputs validated with Zod (`anmeldungEmailInput`, strict)
- [x] No secrets or real customer data committed (tests use stubbed fetch and example addresses)
- [x] No schema change (`encrypted_password` is a column of the Supabase-owned table, declared for reading only, no migration)

## 7. How to test / verify
```bash
npm run typecheck && npm run lint
bash scripts/check-routes.sh
TEST_DB_PORT=54378 npm test -w @d4d/api   # 593 pass
npm run build:web
```
Browser (done in this session on `web-mock-3001`): `/login`, "Erste Anmeldung" card, Weiter, Code senden, wrong code (rejected), demo code, set a password: lands on `/uebersicht` as Cora Neu. Sign out, enter her email: password field. "Passwort vergessen?": code step. `niemand@example.test`: "kein Zugang". Admin card: password, then `/admin/2fa`.

## 8. Open questions and TODOs
- The real flow was not run against Supabase. Unchecked: the six-digit `{{ .Token }}` in the Magic Link template, `verifyOtp` types for a freshly created confirmed user, "Secure password change" after the code, SMTP (the built-in mailer reaches team members only). Checklist: `docs/RUNBOOK.md` 7.6.
- The code proves the inbox only, not a second factor, same as the 2026-12-03 entry said.
- Mock `/registrieren` and `register()` still take the old invitation token if typed by hand. The mock invitation list and token copy remain (the copied link now goes to `/login`).
- The status route lets anyone test whether an address is a customer (accepted). The per-email code limit is in process memory, per API instance.
- A Kunde whose code request ran gets an auth user without a password and no profile. If the landlord never finishes, that row stays.
- Admin accounts without a password are "kein Zugang": D4D creates them in Supabase. A forgotten admin password may hit `insufficient_aal` on the aal1 session (RUNBOOK 7.5).
- `security-reviewer` ran on the diff: no takeover path found. Fixed: admins never get a code (a code gives an aal1 session and nothing in the repo enforces that Supabase refuses a password change then), an admin without a password stays `unbekannt` even with a matching Kunde row, unknown emails no longer use a customer's 5-per-hour code budget, `ensureLogin` accepts only `email_exists` on 422. Not fixed: the `/otp` call still sends the service role key (no anon key in the API config; low), `TRUST_PROXY` defaults to 0 and must match the real proxy count or the strict limit becomes one global bucket behind a proxy (RUNBOOK), an orphan auth user stays if a Kunde email is changed or mistyped (low), the strict IP limit is shared by status, code, linking and sign-in records.
- Admin password resets are now done by D4D staff in Supabase, so RUNBOOK 7.5 still describes the old aal1 case.
- `.claude/launch.json` still carries the `web-mock-3001` entry from the previous session (protected path, needs P1a6's approval).

## 9. Review focus
1. `apps/api/src/services/anmeldung.ts`: who counts as `erstanmeldung`, the confirmed login creation, the per-email limit.
2. `apps/web/src/lib/api/supabase-auth.ts` `verifyEmailCode` and `http.ts` `setPassword`: session after the code, account linking.
3. `apps/web/src/app/login/login-view.tsx` phases and the removed pages.
