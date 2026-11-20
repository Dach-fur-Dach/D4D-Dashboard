# Security fixes: kunde view, Zähler probe (#15), routing cookie, web headers, console checklist

- **Date / time:** 2026-11-20 15:41
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Opus 5.5 (side session of the backend roadmap coordinator)
- **Task given:** Implement issue #36 and bug #15: a kunde view of the Projekt without `vertragsstatus` (O4), stop the meter number probe (#15, decision delegated to the coordinator), assess and harden the readable routing cookie (O3), add web security headers and fix small issues found while reading, write a Supabase console checklist (O1, O2, O9) in `docs/RUNBOOK.md`, update the threat model. No schema change, no Supabase changes, no edits to `http/middleware.ts` or `app.ts`.
- **Status:** Done (PR into `dev`)
- **Issues opened:** None

## 1. Summary
Kunden now get an allowlisted kunde view of their Projekt (`toKundeProjekt`) with the journey step (`schritt`, `schrittLabel`) and `portalFreigeschaltet` instead of `vertragsstatus` and the contract and metering fields; admins keep the full row. Kunden can no longer set `zaehlernummerD4d` or `melo`, so the global unique constraints cannot be used to probe other landlords' meters (#15); the matrix `todo` is a passing test. The web gates on `portalFreigeschaltet`, shows the D4D number read-only for landlords, sends a CSP and security headers, marks the routing cookie `Secure` on HTTPS, and resolves the login `next` parameter with the URL parser. `docs/RUNBOOK.md` Section 6 is the console checklist for P1a6.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/src/validation/inputs.ts` | modified | `zaehlerKunde*Input` without `zaehlernummerD4d` and `melo`; admin shapes renamed `zaehlerAdmin*Input` |
| `apps/api/src/routes/projekt.ts` | modified | Role switch for Zähler inputs; kunde view on GET and PATCH of a Projekt |
| `apps/api/src/services/projekt.ts` | modified | `JOURNEY` record, `journeyOf()`, `toKundeProjekt()`, kunde list mapped |
| `apps/api/src/openapi/document.ts`, `schemas.ts` | modified | `KundeProjekt`, `KundeProjektSummary`, Zähler summaries |
| `apps/api/test/api.test.ts` | modified | Kunde view tests, mapping test, Zähler field tests |
| `apps/api/test/authz-matrix.test.ts` | modified | #15 probe case is a normal test now |
| `packages/shared/src/index.ts` | modified | `portalFreigeschaltet` on `KundeProjekt` and `ProjektSummary` |
| `apps/web/src/lib/api/http.ts` | modified | Kunde mapping from `schritt`, unlock flag from the API, Zähler savers by role, cookie attributes |
| `apps/web/src/lib/mock/api.ts` | modified | Unlock flag in the mock list, cookie attributes |
| `apps/web/src/components/shell.tsx`, `portal/projekt-page.tsx`, `portal/views.tsx` | modified | Gate on `portalFreigeschaltet` |
| `apps/web/src/components/meine-daten/sections.tsx` | modified | "Zählernummer neu" read-only for kunden |
| `apps/web/src/lib/session.ts` | modified | `cookieAttributes()` with `Secure` on HTTPS; comment says hint only |
| `apps/web/next.config.ts` | modified | CSP and security headers, `poweredByHeader: false` |
| `apps/web/src/app/login/login-view.tsx` | modified | `sameSitePath()` |
| `docs/DECISIONS.md` | modified | Two entries: #15 field rule, kunde journey step with mapping table |
| `docs/ARCHITECTURE.md`, `docs/API.md`, `docs/THREAT-MODEL.md`, `docs/RUNBOOK.md` | modified | Kunde view, field rule, O3/O4/O8 updates, Section 6 checklist |
| `ai-docs/2026-11-20_1541_security-fixes.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
Tests first: new cases in `api.test.ts` and the un-todo'd matrix case failed, then passed after each fix. #15: the kunde shapes omit both fields, and `.strict()` answers 400 whether the value exists or not, so used and unused numbers get the same answer. O4: `JOURNEY` is a `Record` over the `vertragsstatus` enum, so a new status does not compile until it is mapped; `toKundeProjekt` names every column it returns, so new columns stay hidden by default. The kunde list maps the summary row the same way. The web turns `schritt` back into a step for the existing Dashboard stepper only; locking reads `portalFreigeschaltet` from the API. Web headers are built in `next.config.ts` from the `NEXT_PUBLIC_*` URLs at build time.

Checked in the browser pane: mock mode (locked landlord sees locks and the locked page on `/zaehler`, unlocked landlord sees the Zähler table, no CSP errors, headers present via curl) and http mode against a local API and a local Postgres (`d4d-secfix-db` on port 54352): Berger's two buildings show step 5 unlocked and step 4 locked, the `/api/projekte` response holds no `vertragsstatus`, the D4D number field is read-only, and saving "Mieter & Zähler" with an old number returns 200.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| #15: kunden cannot set D4D number and MeLo | Unique per Projekt (schema change); answer 409 like 400 | Delegated decision in the brief; no schema change, admins enter these numbers anyway |
| Kunde gets journey step plus label and unlock flag (option A) | Unlock flag only (stepper lost); keep `vertragsstatus` and edit ARCHITECTURE | Asked the coordinator; it chose A and asked for an explicit mapping, a test and the ARCHITECTURE update |
| Allowlist mapper in the service | Drizzle column subset in the query | The PATCH path returns the updated row, so a mapper covers both read and write responses |
| Routing cookie kept, `Secure` added, documented as hint | HttpOnly session via `@supabase/ssr` | Client code writes it and the Supabase session lives in `localStorage`; a new dependency and a session change are outside the brief |
| CSP with `'unsafe-inline'` scripts | Nonce CSP from middleware | A nonce makes every page dynamic and touches `middleware.ts`; recorded as open in O8 |
| `next` resolved with the URL parser and `//` paths refused | Extend the prefix check | Prefix checks missed tab, backslash and dot-segment variants |

## 5. Deviations from docs
`docs/ARCHITECTURE.md` said Vertragsstatus is hidden from customers while the Dashboard showed it. Now the raw status is hidden and the journey step is shown on purpose; ARCHITECTURE and a DECISIONS entry say so (coordinator decision under P1a6's delegation).

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no new routes; `scripts/check-routes.sh` passes)
- [x] `kunde` queries are scoped to the session user (unchanged scoping; responses narrowed)
- [x] Inputs validated with Zod (kunde and admin Zähler shapes)
- [x] No secrets or real customer data committed (synthetic `1D4D999...` and `DE000...` values; local `.env` files are gitignored)
- [x] No schema change

## 7. How to test / verify
```bash
npm run lint -w @d4d/api                   # passes
npm run typecheck                          # passes
npm run build:web                          # passes
TEST_DB_PORT=54350 npm test -w @d4d/api    # 454 tests, 454 pass, 0 todo (after rebasing onto dev with #41)
bash scripts/check-routes.sh               # passes
```
Browser: sign in as the locked and the unlocked demo landlord (mock), and as Berger (http mode with `DEMO_LOGINS=true`), switch buildings, open `/zaehler` and `/meine-daten/mieter`.

## 8. Open questions and TODOs
- **For P1a6 (console):** work through `docs/RUNBOOK.md` Section 6: TOTP for every admin (O1), sign-ups off with "Confirm email" on (O2), delete demo profiles and orphan kunde profiles (O9). Not done here, no console access by design.
- O3 left open: the routing cookie is still readable and forgeable (admin page shells without data). Fix needs the Supabase session in an HttpOnly cookie verified in middleware (`@supabase/ssr`, a new dependency).
- O8 stays Medium: `script-src 'unsafe-inline'` and tokens in `localStorage` or the demo cookie; CSP cannot stop navigation-based exfiltration.
- The CSP is fixed at build time: a changed API or Supabase URL needs a rebuild. Vercel preview toolbars will be blocked (console noise only). The CSP was checked in dev mode only, not on a Vercel deployment.
- The mock API still lets a kunde change the D4D number in "Weitere Zähler" (mock only); the http client refuses it with a field error. The Mieter form field is read-only in both modes.
- Child rows (`wohnung`, `zaehler`, `stromvertrag`) are still returned whole to kunden; none of their columns is staff-only today.
- The security reviewer ran in the background although asked to run in the foreground; its result was awaited before the log and PR. It found a High regression in my first redirect fix (`/.//host` resolved to `//host`), fixed with a check and verified with all its vectors in Node, not in a browser. A second review round was not run.
- Not checked: `npm run lint` for `apps/web` (no such script).
- The read-gate hook again resolved paths against the main checkout; sibling logs had to be read there.
- Local leftovers: Docker container `d4d-secfix-db` (port 54352), `apps/api/.env` and `apps/web/.env.local` in this worktree (gitignored).

## 9. Review focus
1. `apps/api/src/services/projekt.ts`: `JOURNEY` mapping and the `toKundeProjekt` allowlist.
2. `apps/api/src/routes/projekt.ts`: role switch on Projekt GET/PATCH and Zähler POST/PATCH.
3. `apps/web/src/app/login/login-view.tsx` `sameSitePath()`.
4. `apps/web/next.config.ts`: CSP sources against the Vercel and Render URLs.
5. `docs/RUNBOOK.md` Section 6 before running it on the real project.
