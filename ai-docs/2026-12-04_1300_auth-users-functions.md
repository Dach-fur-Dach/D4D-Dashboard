# Read auth.users through database functions

- **Date / time:** 2026-12-04 13:00
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** The deployed `/login` answered "Unbekannter Fehler" on the email step. Find out why and fix it.
- **Status:** Done in code and tests; migration 0006 still to be applied on Supabase (see Section 7)
- **Issues opened:** None

## 1. Summary
`POST /anmeldung/status` returned 500 on the deployed site. Render showed an unhandled error on every call. A permission query in the SQL Editor showed that `d4d_api` had column rights on `auth.users` but no `USAGE` on the `auth` schema, and `GRANT USAGE ON SCHEMA auth` by `postgres` succeeded without effect (Supabase owns the schema). Migration 0006 adds two `SECURITY DEFINER` functions, and the login check and the account linking now call them instead of reading `auth.users`. The account linking had the same missing permission, so it probably never worked on the deployed site.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/drizzle/0006_auth_users_functions.sql`, `meta/*` | added / modified | `public.anmelde_login(text)`, `public.login_confirmed_email(uuid)`, revoke from `PUBLIC`, `anon`, `authenticated`, `service_role`, grant to `d4d_api` if it exists (a notice otherwise), `CREATE OR REPLACE`, deterministic `ORDER BY` |
| `apps/api/src/services/anmeldung.ts` | modified | `findLogin` calls the function |
| `apps/api/src/services/kunde.ts` | modified | `linkKundeByEmail` reads the confirmed email through the function |
| `apps/api/src/db/schema/auth.ts` | modified | `encryptedPassword` removed again, comment says the API role cannot read the table |
| `apps/api/db/tests/02_security.sql` | modified | `anon`, `authenticated`, `service_role` cannot call the functions, no PUBLIC execute, no hash column, case-insensitive lookup, unconfirmed email returns nothing |
| `docs/RUNBOOK.md`, `docs/DATABASE.md`, `docs/DECISIONS.md` | modified | 7.1a rewritten, migration 0006 section, decision entry |
| `ai-docs/2026-12-04_1300_auth-users-functions.md`, `AI_LOGS.md` | added / modified | This log |

## 3. How it was implemented
The functions are `LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''` with fully qualified names. `anmelde_login` returns id, a has-password flag and the profile role for one email, never the hash. `login_confirmed_email` returns the lower-cased email only when `email_confirmed_at` is set, which keeps the fail-closed rule in `linkKundeByEmail`. The migration revokes `EXECUTE` from `PUBLIC`, `anon`, `authenticated` and `service_role` and grants it to `d4d_api` inside a `DO` block that checks the role exists, so local and test databases still migrate.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Two narrow definer functions | `GRANT USAGE ON SCHEMA auth` and column grants | The schema grant has no effect for `postgres`; column grants on `encrypted_password` expose every hash to the API role |
| Return a has-password flag, not the hash | Return the hash | The code only needs "is set" |
| Keep `authUsers` in the Drizzle schema | Remove it | `profile.userId` references it |

## 5. Deviations from docs
- Schema-adjacent change (new migration, auth reads): agreed by P1a6 in chat on 2026-12-04 after the direct grant failed, recorded in `docs/DECISIONS.md`.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (no routes added)
- [x] `kunde` queries are scoped to the session user (no queries added)
- [x] Inputs validated with Zod (no inputs changed)
- [x] No secrets or real customer data committed
- [ ] No schema change: migration 0006 adds two functions, no tables

## 7. How to test / verify
```bash
npm run typecheck && npm run lint -w @d4d/api
TEST_DB_PORT=54378 npm test -w @d4d/api   # 700 pass
npm run db:test -w @d4d/api               # 188 assertions, no drift
```
On Supabase after the merge: apply 0006 (`docs/DATABASE.md` Section 10, Step 2), run the check in `docs/RUNBOOK.md` 7.1a, then `REVOKE SELECT (id, email, email_confirmed_at, encrypted_password) ON auth.users FROM d4d_api;`. Open `/login`, enter an admin email: password field.

## 8. Open questions and TODOs
- Not run against the real project yet: the function bodies read `auth.users` as the migration role, which should work as `postgres` does in the SQL Editor, but this is unverified.
- The column grants P1a6 made on `auth.users` while debugging should be revoked (Section 7).
- Real Supabase code flow (templates, SMTP, `verifyOtp` types) is still untested, see `2026-12-04_1115_email-first-login.md`.

## 9. Review focus
1. `apps/api/drizzle/0006_auth_users_functions.sql`: definer hygiene and the `REVOKE` and `GRANT` lines.
2. `apps/api/src/services/kunde.ts` `linkKundeByEmail`: the unconfirmed email still fails closed.

- `security-reviewer` ran on the diff: no blocker or high finding. Applied: re-runnable migration, deterministic lookup order, a notice when `d4d_api` is missing, behavioural and `service_role` tests, the runbook check. `.claude/launch.json` stays out of the commit.
