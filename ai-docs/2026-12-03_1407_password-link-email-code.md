# Emailed verification code before setting the password (mock)

- **Date / time:** 2026-12-03 14:07
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5
- **Task given:** Show a demo of how a landlord sets their own password and signs in, on the local build. Then: the set-password link should ask for a code that we send, and only after verification can the landlord set the password.
- **Status:** Done for the mock build. Real Supabase flow unchanged (see Section 8).
- **Issues opened:** None

## 1. Summary
Opening an invite or reset link on `/passwort-setzen` now emails a six-digit code in mock mode. The landlord enters it ("E-Mail bestätigen"), and only then sees the password form. Wrong codes are rejected, the code expires after 10 minutes or 5 wrong tries, and "Code erneut senden" issues a new one. The demo page's invitation card now opens this flow instead of `/registrieren`. In http mode nothing changes: `openPasswordLink` reports `codeRequired: false`.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/web/src/lib/api/index.ts` | modified | `PasswordLinkOpened` type, `verifyPasswordLinkCode`, `resendPasswordLinkCode` |
| `apps/web/src/lib/api/http.ts` | modified | `codeRequired: false`; the two new methods throw `notAvailable` |
| `apps/web/src/lib/mock/api.ts` | modified | Code issue, check, resend; `setPassword` requires a verified code |
| `apps/web/src/app/passwort-setzen/passwort-setzen-view.tsx` | modified | New `code` phase with demo code hint and resend |
| `apps/web/src/app/demo/demo-view.tsx` | modified | Card 4 links to `/passwort-setzen?...&type=invite` |
| `apps/web/src/app/login/login-view.tsx`, `(portal)/admin/(console)/einladungen/einladungen-view.tsx` | modified | Demo invite link and copied invite link go to `/passwort-setzen?...&type=invite` (security review finding 1) |
| `.claude/launch.json` | modified | `web-mock-3001` preview entry; port 3000 was taken by another worktree's server |
| `docs/DECISIONS.md` | modified | New entry |
| `ai-docs/2026-12-03_1407_password-link-email-code.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
The pending link in `sessionStorage` (`d4d-mock-password-link`) now also holds the email, the code, when it was sent, the number of wrong tries and a `verified` flag. `openPasswordLink` and `resendPasswordLinkCode` call `sendLinkCode`, which writes a new code, resets tries and adds a mail to the mock outbox (no link, subject "Ihr Bestätigungscode für das Kundenportal"). `verifyPasswordLinkCode` checks expiry and tries, then the code, and sets `verified`. `setPassword` refuses without `verified`. The page shows the code step only when `codeRequired` is true; the mock returns the code as `demoCode`, shown as a "Demo:" hint, like `demoLink` on `/passwort-vergessen`.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Mock only, http unchanged | Wire Supabase email OTP now | P1a6 asked for the local build; the real flow is an auth change needing its own decision |
| Email code | SMS code | Asked "a code which we send"; SMS needs phone numbers and a provider |
| Code only at set-password, not every sign-in | Code on every landlord sign-in | P1a6: "so on verification they can set the password" |
| `codeRequired` flag in the contract | Separate page for the code | Keeps one page and lets http skip the step without breaking |
| Demo card to `/passwort-setzen` | Also add the code to `/registrieren` | `/registrieren` is mock-only self sign-up (DESIGN.md); the real invite path is `/passwort-setzen` |

## 5. Deviations from docs
- 2FA/auth flow change in the mock (AGENTS.md Section 7): requested by P1a6 in chat on 2026-12-03, recorded in `docs/DECISIONS.md`.
- DESIGN.md Section 6 does not list the code step on `/passwort-setzen` yet.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no API routes)
- [x] `kunde` queries are scoped to the session user (no queries)
- [x] Inputs validated with Zod (no API inputs; the page keeps only digits)
- [x] No secrets or real customer data committed
- [x] No schema change

## 7. How to test / verify
```bash
npm run typecheck   # passes
```
Browser (done in this session on `web-mock-3001`, port 3001): `/demo`, "Demo zurücksetzen", card 4 "Einladungslink öffnen". Enter a wrong code (rejected), the demo code (password form opens), set a password: lands on `/uebersicht` as Cora Neu.

## 8. Open questions and TODOs
- Real flow: in http mode the link still goes straight to the password form. An emailed code there adds little on top of the emailed link (same inbox). If wanted, options are Supabase email OTP after `verifyOtp`, or SMS. Needs a decision.
- The code lives in plain `sessionStorage` in the mock; fine for a demo, not a model for the real thing.
- `security-reviewer` ran on this diff. Fixed: invite links moved off `/registrieren` (high); wrong tries now count across resends and resends are capped at 3 (medium); the `Api` comment says only the mock enforces the code (medium); lockout has its own message (low). Verified in the browser: 6 wrong tries lock out, resend is then refused.
- Still open: `/registrieren` itself and mock `register()` / `registerWithGoogle()` still accept an invite token without a code if the URL is typed by hand. Nothing links there anymore. Retiring the page means deleting files (needs P1a6).
- Reopening the link starts a fresh count in the mock. Fine for a demo; a real version needs server-side state.
- `verified` has no time limit once set (low). The `launch.json` entry is a protected path and needs P1a6's approval.

## 9. Review focus
1. `apps/web/src/lib/mock/api.ts`: `setPassword` guard and `checkLinkCode`.
2. `apps/web/src/lib/api/http.ts`: `codeRequired: false` keeps the real flow as it was.
