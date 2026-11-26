# Change log with sign-ins, billing readiness check, invite and password flow

- **Date / time:** 2026-11-26 15:05
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 (orchestrating session plus a 6-agent workflow: 3 builders in worktrees, 1 integrator, security-reviewer, 1 fixer)
- **Task given:** (1) Admins see who last changed a landlord's data, landlord and admin, including sign-ins. (2) A billing readiness check ("ready to be billed", data complete) in the admin section, plus whatever else is relevant. (3) Real invite email, set-password on first sign-in, forgotten password and password change for landlords and admins. (4) Merge the hook worktree root fix (`backend/hooks-worktree-root`) into `backend/dev-testing`. Commit on `backend/dev-testing` and push; do not merge into `dev`.
- **Status:** Done (not tested in a browser or against real Supabase, see Section 8)
- **Issues opened:** None

## 1. Summary
Three branches were built in parallel from `backend/dev-testing` and merged back with `--no-ff`: `backend/change-log-signins`, `backend/abrechnung-readiness`, `backend/invite-password-flow`. A security review on the combined diff led to two follow-up commits: the current-password check moved to the server (`POST /konto/passwort`) and the hook root was limited to checkouts of this repository. `docs/DECISIONS.md` records the auth and schema decision. Corrects `2026-11-25_1530_hooks-worktree-root.md`: that change did loosen a rule (any git repo in the hook cwd became the root); `929f393` narrows it again.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/drizzle/0004_audit_sign_in.sql`, `meta/*` | added | Enum values `anmeldung`, `anmelden` only |
| `apps/api/src/services/audit.ts`, `routes/kunde.ts`, `routes/admin.ts` | modified | `POST /konto/anmeldung`, `GET /admin/audit`, wider Projekt log scope, `zuletztGeaendert` on admin lists |
| `apps/api/src/services/abrechnungsbereitschaft.ts` | added | 12 checks, pure function plus batch loader; `GET /admin/projekte/:id/abrechnungsbereitschaft` |
| `apps/api/src/services/einladung.ts`, `passwort.ts`, `config.ts` | added / modified | Supabase Auth admin REST via `fetch`, `SUPABASE_SERVICE_ROLE_KEY`, `WEB_URL`; `POST /admin/kunden/:id/einladen`, `POST /konto/passwort` |
| `apps/api/src/http/rate-limit.ts`, `validation/inputs.ts`, `openapi/*` | modified | Limits and Zod inputs for the new routes |
| `apps/api/test/*` | added / modified | Change log, readiness, einladung, passwort tests; authz matrix covers the new routes |
| `packages/shared` | modified | Audit entity and action types and labels, readiness types, `MIN_PASSWORD_LENGTH` 8 to 10 |
| `apps/web/src/app/passwort-setzen`, `passwort-vergessen`, `(portal)/konto`, `admin/(console)/protokoll` | added | New pages |
| `apps/web/src/middleware.ts` | modified | `/passwort-*` public |
| `apps/web/src/components/shell.tsx`, `audit-entry.tsx`, admin list and detail | modified / added | Nav (Protokoll, Konto), change log labels, readiness card and badge, Einladen button |
| `apps/web/src/lib/api/*`, `lib/mock/*` | modified | http and mock implementations; mock storage key v5 resets local mock data |
| `.claude/hooks/lib.sh` | modified | Merged worktree root fix, then limited to checkouts of this repo |
| `docs/RUNBOOK.md`, `API.md`, `DATABASE.md`, `DESIGN.md`, `DECISIONS.md` | modified | Runbook Section 7 (invite and password setup, German email templates, test checklist) |
| `ai-docs/2026-11-26_1505_change-log-readiness-auth-flow.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
Workflow: three builder agents, each in its own git worktree and branch, then an integrator that merged them into `backend/dev-testing` and fixed one combined failure (rate limits in the authz matrix test), then the `security-reviewer` agent on `0835ae1..HEAD`, then a fixer for medium and high findings. Sign-ins are recorded by an explicit call from the web after a successful sign-in, deduplicated per user per 30 minutes under an advisory lock. Readiness is computed from existing tables in 6 set-based queries for any number of Projekte. Invite and reset emails link to `/passwort-setzen?token_hash=...&type=...`, which uses `verifyOtp` and then `updateUser`.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Supabase Auth admin REST via `fetch` | `@supabase/supabase-js` in the API | No new dependency |
| Sign-in dedupe by 30-minute window | JWT `session_id` | The principal does not carry it and storing it needs another schema change |
| Readiness needs Vertragsstatus `kundenportal` or later; tax data is a warning | Other thresholds | Proposed in chat; P1a6 said to execute all of it |
| Current password checked on the server | Browser-only check | A stolen session could call `updateUser` directly |
| No automatic invite on status change in http mode | Invite inside `updateProjekt` | Does not fit the generic update transaction; the button covers it. Mock still auto-invites |

## 5. Deviations from docs
- Schema change (0004), auth flows, middleware and a server-held service key: approved by P1a6 in chat on 2026-11-26 ("let's just execute all of them"), recorded in `docs/DECISIONS.md`. P1a6 should confirm at review.
- Merge commit subjects use `:wrench: chore:` because the commit-msg hook rejects `:twisted_rightwards_arrows:`.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (`scripts/check-routes.sh` passes, authz matrix covers them)
- [x] `kunde` queries are scoped to the session user (sign-in and password routes use the token's user only)
- [x] Inputs validated with Zod
- [x] No secrets or real customer data committed (tests stub `fetch`, example addresses only)
- [ ] No schema change: migration 0004, enum values only, approved

## 7. How to test / verify
```bash
npm ci
npm run typecheck
npm run lint -w @d4d/api
bash scripts/check-routes.sh
npm run build:web
TEST_DB_PORT=54375 npm test -w @d4d/api   # 550 pass, 0 fail
```
Real flow: `docs/RUNBOOK.md` Section 7 (service key and `WEB_URL` on Render, redirect URLs and templates in Supabase, apply 0004, then the test checklist with two own addresses).

## 8. Open questions and TODOs
- Not tested against real Supabase: invite, `verifyOtp` with `token_hash`, admin password update, reset email. Default Supabase mailer only delivers to team members.
- Migration 0004 must be applied on Supabase before sign-ins can be logged there.
- Sign-in rows count towards "Zuletzt geändert", so the column can show a sign-in rather than an edit.
- Field names in the log are API column names (`abschlagDefault`), no German field labels yet.
- `GET /admin/audit` and the readiness on `/admin/uebersicht` were not measured against the load seed.
- A password change does not end other sessions. Password checks share Supabase's sign-in rate limit for the API IP.
- Admin forms cannot edit Netzbetreiber, Messstellenbetreiber, Reststrom, Unterschrift, MeLo or MaLo, so those readiness links point to the closest section.
- Low review findings left: `token_hash` stays in the address bar (no referrer policy), `SUPABASE_URL` accepts `http://`, invite `fetch` has no timeout, mock reset shows the demo link only for known accounts.
- Worktrees `.claude/worktrees/wf_e3a502a1-339-1..3` and their branches remain; they are merged and can be removed.

## 9. Review focus
1. `apps/api/src/services/passwort.ts` and `einladung.ts`: service key handling.
2. `apps/web/src/middleware.ts` and `/passwort-setzen`.
3. `apps/api/drizzle/0004_audit_sign_in.sql`.
4. `.claude/hooks/lib.sh` session root.
