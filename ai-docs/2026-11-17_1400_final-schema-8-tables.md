# Final database design: 8 tables

- **Date / time:** 2026-11-17 14:00
- **Human:** P1a6
- **Agent / model:** Claude Code, Claude Sonnet 5.5
- **Task given:** The Docs artifact "D4D Portal DB Schema: Context Handover" is the final database design, update the schema to it. Also prepare the `.env` to connect to Supabase.
- **Status:** Partially done
- **Issues opened:** None

## 1. Summary
The Drizzle schema, migrations, database tests, API and web http client now match the 8 tables of the doc: `profile`, `kunde`, `audit_log`, `projekt`, `wohnung`, `zaehler`, `stromvertrag`, `abrechnung`. `einladung`, `projekt_intern` and `projekt_dokument` are gone. Linking a login to its Kunde now works by verified email on first sign-in. Branch `backend/schema-final-8-tables` is cut from `backend/express-api-schema-v1-1`, not from `dev`.

## 2. Files changed
| File | Change | Notes |
|---|---|---|
| `apps/api/src/db/schema/enums.ts`, `projekt.ts`, `support.ts` | modified | Three tables, `dokument_art` and two audit entity values removed |
| `apps/api/drizzle/*` | regenerated | `0000_core_schema` from drizzle-kit, `0001_hardening` hand-trimmed (no einladung or projekt_intern triggers, function revokes) |
| `apps/api/db/fixtures.sql`, `db/tests/*.sql` | modified | Tests for removed tables dropped, RLS count 8 |
| `apps/api/src/services/einladung.ts`, `routes/einladung.ts` | deleted | Replaced by `linkKundeByEmail` |
| `apps/api/src/services/kunde.ts`, `routes/kunde.ts`, `http/guards.ts` | modified | `POST /api/konto/verknuepfen`, `kontoStatus` now aktiv or keine_einladung |
| `apps/api/src/routes/admin.ts`, `services/projekt.ts`, `validation/inputs.ts`, `app.ts`, `db/seed.ts` | modified | Invitation and intern code removed |
| `apps/api/test/api.test.ts` | modified | Invitation tests replaced by account linking tests |
| `apps/web/src/lib/api/http.ts` | modified | Invitation methods report "not available locally", no internal note call |
| `docs/DATABASE.md`, `docs/API.md`, `docs/DECISIONS.md` | modified | 8 tables, new endpoint, new decision entry |
| `apps/api/.env` | added, gitignored | Supabase template with `<...>` placeholders, no secrets |

## 3. How it was implemented
Compared every table and column of the doc with `src/db/schema`. Columns already matched, so only the three tables, one enum and the two audit values were removed. Migrations were regenerated because nothing was ever applied. `linkKundeByEmail` runs in one transaction: it refuses a login that already has a profile, locks the Kunde row with the lower-cased token email and no `user_id`, creates the kunde profile, links `kunde.user_id` and writes an audit entry. Unknown email, already linked Kunde and second login all answer 404.

## 4. Decisions and alternatives
| Decision | Alternatives considered | Why this one |
|---|---|---|
| Link by verified email | Keep einladung, admin links manually | Human's choice, matches the doc |
| Remove internal note, fees, tariff upload | Keep projekt_intern | Human's choice, matches the doc |
| Keep enums from `enums.ts` (kickoff, mieterstromvertraege, waermepumpe, loeschen) | Trim to the doc's examples | The doc says "values seen" and to check `enums.ts` |
| Keep the web `KontoStatus` value `keine_einladung` | Rename across shared and web | Avoids a frontend contract change in this PR |

## 5. Deviations from docs
Supersedes parts of the "Database schema v1" decision (new entry in `docs/DECISIONS.md`). `docs/ARCHITECTURE.md` was not changed.

## 6. Security and data checklist
- [x] All new routes use `requireRole()` (the new route uses `requireSignedIn()` plus a rate limit, accepted by `scripts/check-routes.sh`)
- [x] `kunde` queries are scoped to the session user
- [x] Inputs validated with Zod (no body on the new route)
- [x] No secrets or real customer data committed (`.env` is gitignored and holds placeholders)
- [x] Schema change approved by the human on 2026-11-17 ("this is the final database design")

## 7. How to test / verify
```bash
npm run db:test -w @d4d/api   # 130 assertions, no drift (needs Docker)
npm test -w @d4d/api          # 29 tests
npm run typecheck
```
All three passed. Not run on a real Supabase project.

## 8. Open questions and TODOs
- Auth change: linking now requires `user_metadata.email_verified === true` in the token and fails closed (403) otherwise. The claim name was taken from Supabase's token layout, not checked against a real project. Test it with a real signup, and keep "Confirm email" on.
- The doc mentions one more `stromvertrag` field after `updated_at` without a name or type. Not in the schema.
- Open in the doc: part-month counting for `verbrauch_hochgerechnet_kwh`, invoice line items, VAT split, `abrechnung` in the audit enum.
- The mock `Api` in `apps/web` still has invitations and the internal note, and the admin Einladungen page and internal note field still show in mock mode. Frontend follow-up. `docs/DESIGN.md` and the web UI need the final decision.
- Invitation emails: Supabase's own invite email is the plan, not wired.
- This branch is based on the unmerged backend branch, so it lacks the `dev` workflow files. Merge `dev` before the PR.
- `apps/api/.env` is only in this worktree, copy it to the checkout you run from and fill in the `<...>` values.

## 9. Review focus
1. `linkKundeByEmail` in `apps/api/src/services/kunde.ts`: account takeover by email.
2. `apps/api/drizzle/0001_hardening.sql`: still complete after removing einladung.
3. The regenerated `0000_core_schema.sql`.

## 10. Security review result
The `security-reviewer` subagent found no critical issue. Fixed in this session: email verification is now enforced in code (was only assumed), the profile insert race returns 409 instead of 500, and a stale comment in `getProjekt` was corrected. Privilege escalation to admin through the new route is not possible (role is fixed to kunde, any existing profile returns 409).

Open, needs a human decision:
- `vertragsstatus` still reaches kunden through `summaryColumns` and `getProjekt`. This predates this change and was kept on `projekt` on purpose (the portal sections unlock by it).
- Rate limit on `/konto/verknuepfen` is per IP and in memory. Set `TRUST_PROXY=1` behind Caddy or Nginx, and consider a per-user limit.
- Email case handling differs slightly between JS `toLowerCase` and Postgres `lower()` for non-ASCII emails. A failed match, not a takeover.
- Admins lose the internal note in http mode without an error message (the mock still shows it).
- The migrations were edited in place. This is only safe because no database has applied `0000` or `0001` yet. Confirm that before running them anywhere shared.
